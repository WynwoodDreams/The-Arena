#!/usr/bin/env python3
"""One-time patch: make the 6 AM infrastructure check really test n8n.

Usage: python3 patch-n8n.py https://your-n8n-address
Replaces the fixed "n8n: not checked" text with a call to n8n's /healthz page.
Keeps a backup next to the script and restores it if the result does not compile.
"""
import os
import py_compile
import shutil
import sys

TARGET = sys.argv[2] if len(sys.argv) > 2 else "/data/scripts/miasi-infrastructure.py"
OLD = '"n8n: not checked"'
HELPER = '''def n8n_status():
    import urllib.error, urllib.request
    try:
        with urllib.request.urlopen({url!r} + "/healthz", timeout=15) as response:
            return "n8n: healthy" if response.status == 200 else "n8n: HTTP {{}}".format(response.status)
    except urllib.error.HTTPError as error:
        return "n8n: HTTP {{}}".format(error.code)
    except Exception:
        return "n8n: unreachable"
'''


def main():
    if len(sys.argv) < 2 or not sys.argv[1].startswith("https://"):
        sys.exit("Usage: python3 patch-n8n.py https://your-n8n-address")
    url = sys.argv[1].rstrip("/")
    with open(TARGET, encoding="utf-8") as handle:
        lines = handle.read().split("\n")
    hits = [i for i, line in enumerate(lines) if OLD in line]
    if len(hits) != 1:
        sys.exit("Nothing changed: expected one line with {} and found {}.".format(OLD, len(hits)))
    at = hits[0]
    indent = lines[at][:len(lines[at]) - len(lines[at].lstrip())]
    lines[at] = lines[at].replace(OLD, "n8n_status()")
    lines[at:at] = [indent + line if line else line for line in HELPER.format(url=url).rstrip("\n").split("\n")]
    backup = TARGET + ".bak"
    shutil.copy2(TARGET, backup)
    with open(TARGET, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines))
    try:
        py_compile.compile(TARGET, doraise=True)
    except py_compile.PyCompileError as error:
        shutil.copy2(backup, TARGET)
        sys.exit("Nothing changed: the patched script did not compile, so the original was restored. {}".format(error.msg))
    scope = {}
    exec(HELPER.format(url=url), scope)
    print("Patched. Backup saved as {}".format(os.path.basename(backup)))
    print("Live check now says: " + scope["n8n_status"]())


if __name__ == "__main__":
    main()
