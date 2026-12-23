#!/usr/bin/env python3
"""One-time patch: make check scripts that use no AI say so.

Usage: python3 patch-model.py /data/scripts/miasi-infrastructure.py [more scripts]
Adds "model": "none" next to "tokenUsage" in the report each script sends. A script that already names a
model, or looks like it calls one, is left alone. Keeps a backup and restores it if the result does not compile.
"""
import py_compile
import re
import shutil
import sys

CALLS_AI = re.compile(r"chat/completions|openrouter|api\.openai|api\.anthropic|which\(.hermes|\[\s*[\"']hermes[\"']", re.I)
FIELD = re.compile(r"([\"'])tokenUsage\1\s*:")


def patch(path):
    with open(path, encoding="utf-8") as handle:
        text = handle.read()
    if re.search(r"[\"']model[\"']", text):
        return "left alone, it already names a model"
    if CALLS_AI.search(text):
        return "left alone, it looks like it calls an AI model"
    if len(FIELD.findall(text)) != 1:
        return "left alone, expected one \"tokenUsage\" field"
    backup = path + ".model.bak"
    shutil.copy2(path, backup)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(FIELD.sub(lambda m: "{0}model{0}: {0}none{0}, {1}".format(m.group(1), m.group(0)), text))
    try:
        py_compile.compile(path, doraise=True)
    except py_compile.PyCompileError:
        shutil.copy2(backup, path)
        return "left alone, the patched script did not compile"
    return "patched, backup saved as " + backup


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for script in sys.argv[1:]:
        try:
            print("{}: {}".format(script, patch(script)))
        except OSError as error:
            print("{}: {}".format(script, error.strerror))
