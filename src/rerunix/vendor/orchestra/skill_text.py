"""SKILL.md and skill.yaml as text: the front matter, the H2 sections, the numbered steps.

Shared by the skill check (skill_check.py) and the Skills pages. Pure: no
network and no file reads; it imports no repo module.
"""

from __future__ import annotations

import re

import yaml

import yaml_text

STEP = re.compile(r"^(\d+)\.\s+(.*)$", re.MULTILINE)
MD_LINK = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
_H2 = re.compile(r"^## (.+?)\s*$", re.MULTILINE)
_TOOL_LEAD = re.compile(r"^\*\*`([a-z][a-z0-9_]*)`\.\*\*")


def split_front(text: str) -> tuple[dict | None, str | None, str]:
    """(front matter, error, body). The error is None when the front matter is a mapping."""
    if not text.startswith("---"):
        return None, "the file must start with YAML front matter", text
    parts = text.split("---", 2)
    if len(parts) < 3:
        return None, "the file must start with YAML front matter", text
    try:
        front = yaml_text.parse(parts[1])
    except yaml.YAMLError as err:
        return None, f"the front matter is not YAML: {err}", parts[2]
    if not isinstance(front, dict):
        return None, "the front matter must be a mapping", parts[2]
    return front, None, parts[2]


def parse_contract(text: str | None) -> tuple[dict | None, str | None]:
    """(contract, error) from skill.yaml text. (None, None) when there is no file."""
    if text is None:
        return None, None
    try:
        data = yaml_text.parse(text)
    except yaml.YAMLError as err:
        return None, f"skill.yaml is not YAML: {err}"
    if not isinstance(data, dict):
        return None, "skill.yaml must be a mapping"
    return data, None


def sections(body: str) -> list[tuple[str, str]]:
    """Each H2 section of the body as (heading, text), in file order."""
    found = list(_H2.finditer(body))
    out = []
    for index, match in enumerate(found):
        end = found[index + 1].start() if index + 1 < len(found) else len(body)
        out.append((match.group(1), body[match.end() : end]))
    return out


def section(body: str, title: str) -> str | None:
    return next((text for heading, text in sections(body) if heading == title), None)


def steps(body: str) -> list[tuple[int, str]]:
    return [(int(n), line) for n, line in STEP.findall(body)]


def tool_leads(body: str) -> list[tuple[int, str]]:
    rows = []
    for n, line in steps(body):
        match = _TOOL_LEAD.match(line)
        if match:
            rows.append((n, match.group(1)))
    return rows


def tool_steps(body: str, tools: list) -> list[dict]:
    """Each listed tool and the first numbered step that leads with it."""
    leads = tool_leads(body)
    return [
        {"name": tool, "step": next((n for n, name in leads if name == tool), None)}
        for tool in tools
        if isinstance(tool, str)
    ]


def plain_words(line: str) -> int:
    line = MD_LINK.sub(r"\1", line)
    line = re.sub(r"`[^`]+`", "x", line)
    return len(re.findall(r"[A-Za-z0-9']+", line))
