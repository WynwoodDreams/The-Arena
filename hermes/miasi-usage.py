#!/usr/bin/env python3
"""Sends the Arena what each scheduled Hermes session used. No AI model, no dependencies, no secrets in this file.

Hermes counts model, tokens and cost for every session in its own database. This reads finished
scheduled sessions from there, read only, and posts those figures. It never reads or sends messages.

Hermes tags a session by how it was started. Sessions it scheduled itself are "cron"; a script
that shells out to "hermes ... -z" the way the writing tasks do is tagged "oneshot" instead, even
on a schedule. Both count as scheduled work. "cli", "local" and "webui" are a person typing at
Hermes directly and are left out, so personal chats never show up as Arena spending.

Run it on a schedule. It remembers what it sent. Add --dry-run to print without posting.
"""
import contextlib
import datetime
import json
import os
import sqlite3
import sys
import time
import urllib.request

ARENA = "https://the-arena-gamma.vercel.app"
HOME = os.environ.get("HERMES_HOME", "/data")
SENT = os.path.join(os.path.expanduser("~"), ".hermes", "arena-usage-sent.json")
DAYS = 14
BATCH = 100


def arena_key():
    try:
        with open(os.path.join(os.path.expanduser("~"), ".hermes", "arena-key"), encoding="utf-8") as handle:
            return handle.read().strip()
    except OSError:
        return ""


def finished(path, since):
    with contextlib.closing(sqlite3.connect("file:{}?mode=ro".format(path), uri=True, timeout=20)) as db:
        db.row_factory = sqlite3.Row
        return [dict(row) for row in db.execute(
            "SELECT id, title, model, started_at, ended_at, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,"
            " estimated_cost_usd, actual_cost_usd, cost_status FROM sessions"
            " WHERE source IN ('cron', 'oneshot') AND ended_at IS NOT NULL AND ended_at >= ? ORDER BY ended_at", (since,))]


def figures(row):
    def iso(seconds):
        return datetime.datetime.fromtimestamp(seconds, datetime.timezone.utc).isoformat()
    cost = row["actual_cost_usd"] if row["actual_cost_usd"] is not None else row["estimated_cost_usd"]
    return {
        "id": row["id"],
        "title": (row["title"] or "").split(" \u00b7 ")[0][:80],  # the job's name, without the date Hermes adds
        "model": row["model"],
        "start": iso(row["started_at"]), "end": iso(row["ended_at"]),
        "tokens": sum(row[k] or 0 for k in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")),
        "cost": round(cost or 0, 6),
        "included": row["cost_status"] == "included",  # covered by a subscription, so no charge per run
    }


def main():
    try:
        with open(SENT, encoding="utf-8") as handle:
            sent = set(json.load(handle))
    except (OSError, ValueError):
        sent = set()
    database = os.path.join(HOME, "state.db")
    try:
        rows = finished(database, time.time() - DAYS * 86400)
    except sqlite3.Error as error:
        sys.exit("Could not read {}: {}. Set HERMES_HOME if Hermes lives elsewhere.".format(database, error))
    recent = {row["id"] for row in rows}
    new = [figures(row) for row in rows if row["id"] not in sent]
    if "--dry-run" in sys.argv:
        print(json.dumps(new, indent=2))
        return
    key = arena_key()
    if not key:
        sys.exit("No Arena key found in ~/.hermes/arena-key, so nothing was posted to the Arena.")
    for at in range(0, len(new), BATCH):
        batch = new[at:at + BATCH]
        request = urllib.request.Request(ARENA + "/api/activity/meter", data=json.dumps({"sessions": batch}).encode(),
                                         headers={"Content-Type": "application/json", "x-arena-key": key})
        with urllib.request.urlopen(request, timeout=30):
            pass
        sent |= {session["id"] for session in batch}
        with open(SENT + ".new", "w", encoding="utf-8") as handle:
            json.dump(sorted(sent & recent), handle)
        os.replace(SENT + ".new", SENT)
    # Quiet when there is nothing new, so a schedule that delivers output stays silent.
    if new:
        print("Sent {} sessions to the Arena, {} tokens, ${:.4f}.".format(
            len(new), sum(s["tokens"] for s in new), sum(s["cost"] for s in new)))


if __name__ == "__main__":
    main()
