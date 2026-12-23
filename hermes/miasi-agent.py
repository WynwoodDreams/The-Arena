#!/usr/bin/env python3
"""Hermes writing tasks. Each one gathers facts in Python, asks the Hermes model to
write from those facts only, then reports the text with its real tokens and cost.

Install one copy per task in the Hermes scripts folder. The file name picks the task:
  miasi-story.py   weekly: what changed in the Miami-Dade booking totals
  miasi-writer.py  weekly: a build-in-public post from the week's commits
  miasi-brief.py   daily: a short brief of the last 24 hours of Hermes reports

The finished text is the only thing printed to stdout, so a cron job can deliver it
to a phone. Add --dry-run to skip posting to the Arena (the model still runs).
"""
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ARENA = "https://the-arena-gamma.vercel.app"
ARREST = "https://www.arrestintelligence.com"
REPOS = [
    ("Agent Arena", "The-Arena"), ("BuildersBench", "4Projects"), ("Opportunity Board", "COB"),
    ("Arrest Intelligence", "miamiArrest-dashboard"), ("EM Riders", "Emnova-Prjoect"),
    ("MDPD Dashboard", "-mdpd-dashboard"), ("Miami Environmental Intel", "mia-environmental-intel"),
    ("Grants MIA", "Grants-Mia"), ("Miami Control Room", "miami-control-room"),
]
# A small model that follows instructions reliably. gpt-oss-20b misfired on the morning brief.
MODEL = "anthropic/claude-haiku-4-5"
WRITINGS = ("Weekly story", "Build in public", "Morning brief")
RULES = ("Use only the facts below. Do not use tools, browse or run commands. Never invent a number, "
         "name or cause. Plain text only, no markdown, no hashtags, no emoji.\n\n")


class Skip(Exception):
    """Nothing to write about; report the reason without calling the model."""


def setting(name):
    if os.environ.get(name):
        return os.environ[name]
    try:
        with open(os.path.join(os.environ.get("HERMES_HOME", "/data"), ".env"), encoding="utf-8") as handle:
            for line in handle:
                key, found, value = line.strip().partition("=")
                if found and key == name:
                    return value.strip().strip("\"'")
    except OSError:
        pass
    return ""


def arena_key():
    try:
        with open(os.path.join(os.path.expanduser("~"), ".hermes", "arena-key"), encoding="utf-8") as handle:
            return handle.read().strip()
    except OSError:
        return setting("ARENA_ACCESS_KEY")


def fetch(url, headers=None):
    request = urllib.request.Request(url, headers={"User-Agent": "hermes-agent-task", **(headers or {})})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def reason(error):
    return "HTTP {}".format(error.code) if isinstance(error, urllib.error.HTTPError) else str(error) or type(error).__name__


def story(now):
    data = fetch(ARREST + "/metrics.json")
    trend = data.get("trend")
    if not trend:
        raise Skip("the booking trend is not in the published data")
    facts = {
        "dataThrough": trend.get("lastDate"),
        "bookingsLast7Days": trend.get("last7"), "bookingsPrevious7Days": trend.get("prev7"),
        "bookingsLast30Days": trend.get("last30"), "bookingsPrevious30Days": trend.get("prev30"),
        "chargesLatest365Days": trend.get("recent365"), "chargesPrior365Days": trend.get("prior365"),
        "chargesByCategoryYearOverYear": trend.get("yearOverYear"),
        "bookingsByWeekdaySundayFirst": trend.get("weekday"),
        "bookingMix": data.get("bookingMix"),
        "returns": {k: v for k, v in (data.get("returns") or {}).items() if k != "buckets"},
        "topCharges": data.get("top5Charges"),
    }
    return "Weekly story", (
        "Write a short weekly note, 120 words at most, titled 'This week in Miami-Dade bookings'. "
        "Lead with the single biggest change in these totals and give the numbers behind it. "
        "These are booking counts, not convictions, so do not say or imply anyone is guilty and do not explain why a number moved. "
        + RULES + json.dumps(facts))


def writer(now):
    token = setting("GITHUB_TOKEN")
    if not token:
        raise Skip("GITHUB_TOKEN is not set")
    headers = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"}
    since = (now - datetime.timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
    work, failed = [], []
    for name, repo in REPOS:
        try:
            commits = fetch("https://api.github.com/repos/WynwoodDreams/{}/commits?per_page=40&since={}".format(repo, since), headers)
        except Exception as error:
            failed.append("{} ({})".format(name, reason(error)))
            continue
        lines = [c["commit"]["message"].split("\n")[0][:140] for c in commits]
        lines = [m for m in lines if not m.lower().startswith(("merge ", "chore"))]
        if lines:
            work.append({"project": name, "changes": lines[:12]})
    if not work:
        raise Skip("no commits in the last 7 days" + (", and could not read " + ", ".join(failed) if failed else ""))
    return "Build in public", (
        "Write a LinkedIn post, 150 words at most, in the first person, about what I built this week. "
        "Pick the two or three changes a non-engineer would care about and say what each does for a user. "
        "Skip internal chores and security details. End with one plain sentence about what is next only if the facts show it. "
        + RULES + json.dumps(work))


def brief(now):
    rows = fetch(ARENA + "/api/activity/list", {"x-arena-key": arena_key()})["activities"]
    cutoff = (now - datetime.timedelta(hours=24)).isoformat()[:19]
    latest = {}
    for row in rows:  # newest first, so the first report seen for a check is its current state
        # The daily report repeats what the day's checks found, so it can be out of date by morning.
        summary = re.search(r"daily (?:report|brief|summary)", row["status"] + " " + (row.get("task") or "")[:40], re.I)
        if row.get("agent") == "Hermes" and row["status"] not in WRITINGS and not summary and row["created_at"] >= cutoff:
            latest.setdefault(row["status"], (row.get("task") or "")[:700])
    if not latest:
        raise Skip("no Hermes reports in the last 24 hours")
    return "Morning brief", (
        "Write a morning brief for a phone, 90 words at most. Start with exactly this line: '{} checks reported in the last 24 hours.' "
        "Then list each real problem in one short line with the project name. If nothing is wrong, say so in one line. "
        "Do not list things that are fine, and do not count projects or items yourself. "
        "Each entry below is the latest result of one check. "
        .format(len(latest)) + RULES + json.dumps([{"check": k, "found": v} for k, v in latest.items()]))


def tokens_in(usage):
    """The total Hermes gives, or the sum of its parts when it gives none."""
    parts = ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")
    return int(usage.get("total_tokens") or 0) or sum(int(usage.get(part) or 0) for part in parts)


def ask(prompt):
    """Returns the text, what it used, and what went wrong. A failed run still costs money, so its use is kept."""
    hermes = shutil.which("hermes") or "hermes"
    with tempfile.TemporaryDirectory() as folder:
        usage_file = os.path.join(folder, "usage.json")
        run = subprocess.run([hermes, "-m", MODEL, "-z", prompt, "--usage-file", usage_file],
                             capture_output=True, text=True, timeout=600)
        try:
            with open(usage_file, encoding="utf-8") as handle:
                usage = json.load(handle)
        except (OSError, ValueError):
            usage = {}
    total = usage.get("total_including_auxiliary") or {}
    used = (tokens_in(total) or tokens_in(usage), float(total.get("estimated_cost_usd") or usage.get("estimated_cost_usd") or 0),
            usage.get("model") or MODEL)
    text = run.stdout.strip()
    problem = None
    if run.returncode or usage.get("failed") or not text:
        problem = "the model run failed" + (": " + run.stderr.strip()[-200:] if run.stderr.strip() else "")
    return text, used, problem


def main():
    started = time.monotonic()
    name = os.path.basename(sys.argv[0])
    task = next((t for key, t in (("story", story), ("writer", writer), ("brief", brief)) if key in name), None)
    if not task:
        sys.exit("Name this file miasi-story.py, miasi-writer.py or miasi-brief.py.")
    status = {"story": "Weekly story", "writer": "Build in public", "brief": "Morning brief"}[task.__name__]
    text, tokens, cost, model = "", 0, 0.0, "none"  # until the model is called
    try:
        status, prompt = task(datetime.datetime.now(datetime.timezone.utc))
        model = MODEL
        text, (tokens, cost, model), problem = ask(prompt)
        if problem:
            raise RuntimeError(problem)
    except Skip as skip:
        text = "Nothing written: {}.".format(skip)
    except Exception as error:
        text = "Could not write this: {}.".format(reason(error))
    print(text)
    print("{} tokens, ${:.6f}, model {}".format(tokens, cost, model), file=sys.stderr)
    if "--dry-run" in sys.argv:
        return
    report = {"agent": "Hermes", "status": status, "task": text, "model": model,
              "executionTimeMs": round((time.monotonic() - started) * 1000), "tokenUsage": tokens, "cost": cost}
    request = urllib.request.Request(ARENA + "/api/activity/report", data=json.dumps(report).encode(),
                                     headers={"Content-Type": "application/json", "x-arena-key": arena_key()})
    with urllib.request.urlopen(request, timeout=30) as response:
        print("Posted to the Arena: HTTP {}".format(response.status), file=sys.stderr)


if __name__ == "__main__":
    main()
