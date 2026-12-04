"""Checker: a SKILL.md description says "Use when" and has at most 25 words.

Run as `check_use_when.py <SKILL.md>`. Exit 0 = passes, 1 = fails, 2 = unreadable.
A demo checker for `rerunix verify`: it turns a by-eye step into a script.
"""

import re
import sys


def description(text: str) -> str | None:
    match = re.match(r"^---\n(.*?)\n---", text, re.DOTALL)
    if not match:
        return None
    line = re.search(r"^description:\s*(.+)$", match.group(1), re.MULTILINE)
    return line.group(1).strip().strip("\"'") if line else None


def main(path: str) -> int:
    try:
        text = open(path, encoding="utf-8").read()
    except OSError:
        return 2
    desc = description(text)
    if not desc:
        return 1
    return 0 if "use when" in desc.lower() and len(desc.split()) <= 25 else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1]))
