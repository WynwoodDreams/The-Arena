#!/usr/bin/env python3
"""Extra Hermes checks. No AI model, no dependencies, no secrets in this file.

Install one copy per job in the Hermes scripts folder. The file name picks the check:
  miasi-freshness.py  is published data still updating?
  miasi-grants.py     grants closing soon, or whose text mentions a date that passed
  miasi-builds.py     latest GitHub Actions result on each project's default branch

Add --dry-run to print the report without posting it to the Arena.
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

ARENA = "https://the-arena-gamma.vercel.app"
GRANTS = "https://grants-mia.vercel.app"
ARREST = "https://www.arrestintelligence.com"
REPOS = [
    ("Agent Arena", "The-Arena"), ("BuildersBench", "4Projects"), ("Opportunity Board", "COB"),
    ("Arrest Intelligence", "miamiArrest-dashboard"), ("EM Riders", "Emnova-Prjoect"),
    ("MDPD Dashboard", "-mdpd-dashboard"), ("Miami Environmental Intel", "mia-environmental-intel"),
    ("Grants MIA", "Grants-Mia"), ("Miami Control Room", "miami-control-room"),
]
SOON_DAYS = 14
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def setting(name):
    """Environment first, then the Hermes .env file: cron may not pass secrets through."""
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
    """Same file the existing Hermes reports read: ~/.hermes/arena-key."""
    try:
        with open(os.path.join(os.path.expanduser("~"), ".hermes", "arena-key"), encoding="utf-8") as handle:
            return handle.read().strip()
    except OSError:
        return setting("ARENA_ACCESS_KEY")


def fetch(url, headers=None):
    request = urllib.request.Request(url, headers={"User-Agent": "hermes-watch", **(headers or {})})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read().decode("utf-8")


def script_data(text):
    """The Grants MIA data files are 'window.NAME = {strict JSON}'."""
    return json.JSONDecoder().raw_decode(text, text.index("{", text.index("window.")))[0]


def reason(error):
    return "HTTP {}".format(error.code) if isinstance(error, urllib.error.HTTPError) else type(error).__name__


def clean(text, limit=38):
    text = re.sub(r"[|:\s]+", " ", str(text)).strip()
    return text if len(text) <= limit else text[:limit - 3].rstrip() + "..."


def freshness(today):
    sources = [
        ("Arrest Intelligence data", 3, lambda: json.loads(fetch(ARREST + "/metrics.json"))["lastUpdated"]),
        ("Grants MIA news", 18, lambda: script_data(fetch(GRANTS + "/data/news.js"))["meta"]["lastUpdated"]),
        ("Grants MIA source check", 9, lambda: json.loads(fetch(GRANTS + "/data/sources.json"))["generatedAt"]),
    ]
    found = []
    for name, limit, read in sources:
        try:
            age = (today - datetime.date.fromisoformat(read()[:10])).days
        except Exception as error:
            found.append("{}: could not read the update date ({})".format(name, reason(error)))
            continue
        when = "updated today" if age <= 0 else "last updated {} day{} ago".format(age, "" if age == 1 else "s")
        found.append("{}: {}{}".format(name, "warning, " if age > limit else "", when))
    return "Data freshness", found


def past_dates(text, today):
    """Full dates in the text that have passed, except 'as of' style notes."""
    for match in re.finditer(r"\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (20\d\d)", text):
        if match[1].lower() not in MONTHS or re.search(r"(as of|since|opened|began|verified|posted)\s*$", text[:match.start()], re.I):
            continue
        try:
            date = datetime.date(int(match[3]), MONTHS.index(match[1].lower()) + 1, int(match[2]))
        except ValueError:
            continue
        if date < today:
            yield match[0]


def grants(today):
    try:
        listed = script_data(fetch(GRANTS + "/data/grants.js"))["grants"]
    except Exception as error:
        return "Grant deadlines", ["Grants MIA: could not read the grant list ({})".format(reason(error))]
    found = []
    for grant in listed:
        name = clean(grant["title"])
        if grant.get("deadline"):
            days = (datetime.date.fromisoformat(grant["deadline"][:10]) - today).days
            if 0 <= days <= SOON_DAYS:
                found.append("{}: warning, closes {}".format(name, "today" if days == 0 else "in {} day{}".format(days, "" if days == 1 else "s")))
        elif grant.get("status") in ("open", "closing-soon"):
            stale = list(past_dates(grant.get("deadlineText") or "", today))
            if stale:
                found.append("{}: warning, listed as open but mentions {}".format(name, stale[0]))
    return "Grant deadlines", found or ["{} grants read, none closing within {} days".format(len(listed), SOON_DAYS)]


def builds(today):
    token = setting("GITHUB_TOKEN")
    if not token:
        return "Build status", ["GitHub: could not check, GITHUB_TOKEN is not set"]
    headers = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"}
    found = []
    for name, repo in REPOS:
        base = "https://api.github.com/repos/WynwoodDreams/" + repo
        try:
            branch = json.loads(fetch(base, headers))["default_branch"]
            runs = json.loads(fetch(base + "/actions/runs?status=completed&per_page=100&branch=" + branch, headers))["workflow_runs"]
        except Exception as error:
            found.append("{}: could not check ({})".format(name, reason(error)))
            continue
        latest = {}
        for run in runs:  # newest first
            latest.setdefault(run["workflow_id"], run)
        bad = [r for r in latest.values() if r["conclusion"] in ("failure", "timed_out", "startup_failure")]
        for run in bad:
            found.append("{}: {} failed on {}".format(name, clean(run["name"]), run["created_at"][:10]))
        if not bad:
            found.append("{}: {}".format(name, "builds passing" if latest else "has no GitHub builds"))
    return "Build status", found


def main():
    started = time.monotonic()
    name = os.path.basename(sys.argv[0])
    check = next((c for key, c in (("freshness", freshness), ("grants", grants), ("builds", builds)) if key in name), None)
    if not check:
        sys.exit("Name this file miasi-freshness.py, miasi-grants.py or miasi-builds.py.")
    status, found = check(datetime.date.today())
    report = {"agent": "Hermes", "status": status, "task": " | ".join(found),
              "executionTimeMs": round((time.monotonic() - started) * 1000), "model": "none", "tokenUsage": 0, "cost": 0}
    print(status + "\n" + "\n".join(found))
    if "--dry-run" in sys.argv:
        return
    key = arena_key()
    if not key:
        sys.exit("No Arena key found in ~/.hermes/arena-key, so nothing was posted to the Arena.")
    request = urllib.request.Request(ARENA + "/api/activity/report", data=json.dumps(report).encode(),
                                     headers={"Content-Type": "application/json", "x-arena-key": key})
    with urllib.request.urlopen(request, timeout=30) as response:
        print("Posted to the Arena: HTTP {}".format(response.status))


if __name__ == "__main__":
    main()
