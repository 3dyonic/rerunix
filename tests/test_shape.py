"""rerunix check: Orchestra's rules, run on folders on disk, with exit codes that match the verdict."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from rerunix import cli, shape

REPO = Path(__file__).resolve().parents[1]

GOOD_MD = """---
name: memo-writer
description: Write a decision memo. Use when a decision is made.
metadata:
  version: 1.0.0
---

# Memo writer

## Why

The next session needs the decision.

## When

1. A decision is made.
"""

GOOD_YAML = """name: memo-writer
version: 1.0.0
owner: yonatan
status: active
vertical: core
lessons_home: skill:memo-writer
tools: []
scripts: []
"""


def make_skill(root: Path, name: str = "memo-writer", md: str = GOOD_MD, yaml_text: str | None = GOOD_YAML) -> Path:
    folder = root / name
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(md)
    if yaml_text is not None:
        (folder / "skill.yaml").write_text(yaml_text)
    return folder


def failing(report: dict) -> set[str]:
    return {c["rule_id"] for c in report["checks"] if c["status"] == "fail" and c["required"]}


def test_vendored_rules_match_their_recorded_hashes():
    assert shape.vendor_drift() == []
    assert len(shape.source()["commit"]) == 40


def test_a_skill_that_meets_the_standard_passes(tmp_path):
    report = shape.check_files(shape.read_skill(make_skill(tmp_path)))
    assert report["valid"] is True
    assert failing(report) == set()
    assert report["source"]["repo"] == "3dyonic/orchestra"


@pytest.mark.parametrize(
    ("md", "yaml_text", "rule"),
    [
        (GOOD_MD.replace("Use when a decision is made.", "For decisions."), GOOD_YAML, "fm.description.use_when"),
        (GOOD_MD.replace("## Why", "## Reason"), GOOD_YAML, "why.present"),
        (GOOD_MD.replace("## When", "## Trigger"), GOOD_YAML, "when.present"),
        (GOOD_MD.replace("name: memo-writer", "name: other-name"), GOOD_YAML, "fm.name.matches_folder"),
        (GOOD_MD, None, "contract.present"),
        (GOOD_MD, GOOD_YAML.replace("version: 1.0.0", "version: 2.0.0"), "fm.metadata.version_matches"),
        (
            GOOD_MD.replace("Write a decision memo.", "Write " + "a very long " * 8 + "memo."),
            GOOD_YAML,
            "fm.description.max_words",
        ),
    ],
)
def test_each_broken_copy_fails_its_rule(tmp_path, md, yaml_text, rule):
    report = shape.check_files(shape.read_skill(make_skill(tmp_path, md=md, yaml_text=yaml_text)))
    assert report["valid"] is False
    assert rule in failing(report)


def test_named_tools_must_be_real_when_the_tool_list_is_given(tmp_path):
    yaml_text = GOOD_YAML.replace("tools: []", "tools: [made_up_tool]")
    folder = make_skill(tmp_path, yaml_text=yaml_text)
    tools = shape.ToolNames(core=frozenset({"recall"}), known=frozenset({"recall"}))
    assert "procedure.tools.core" in failing(shape.check_files(shape.read_skill(folder), tools))


def test_find_skills_walks_a_parent_folder(tmp_path):
    make_skill(tmp_path / "pack", "memo-writer")
    make_skill(tmp_path / "pack", "other", md=GOOD_MD.replace("memo-writer", "other"))
    assert [p.name for p in shape.find_skills(tmp_path / "pack")] == ["memo-writer", "other"]


def test_cli_exit_codes_follow_the_verdict(tmp_path, capsys):
    good = make_skill(tmp_path / "a")
    bad = make_skill(tmp_path / "b", yaml_text=None)
    assert cli.main(["check", str(good)]) == cli.OK
    assert cli.main(["check", str(good), str(bad)]) == cli.REJECT
    assert cli.main(["check", str(tmp_path / "missing")]) == cli.USAGE
    (tmp_path / "empty").mkdir()
    assert cli.main(["check", str(tmp_path / "empty")]) == cli.USAGE


def test_cli_json_report_names_the_rules_source(tmp_path, capsys):
    cli.main(["check", "--json", str(make_skill(tmp_path))])
    data = json.loads(capsys.readouterr().out)
    assert data["source"]["commit"] == shape.source()["commit"]
    assert data["reports"][0]["valid"] is True
    assert len(data["reports"][0]["sha256"]) == 64


def test_the_repos_own_skills_pass_the_gate():
    assert cli.main(["check", str(REPO / "skills")]) == cli.OK


# A well-made third-party skill: spec front matter, short description, no Orchestra house style.
PORTABLE_MD = """---
name: memo-writer
description: Write a decision memo. Use when a decision is made.
---

# Memo writer

## Steps

1. Write the decision in one line.
"""


def test_a_skill_without_house_style_is_portable_pass_and_full_reject(tmp_path):
    report = shape.check_files(shape.read_skill(make_skill(tmp_path, md=PORTABLE_MD, yaml_text=None)))
    assert report["tiers"] == {"full": False, "portable": True}
    assert report["valid"] is False  # Orchestra's own verdict is untouched
    assert failing(report) and all(shape.is_house_style(rule) for rule in failing(report))


def test_a_quality_rule_still_rejects_the_portable_tier(tmp_path):
    md = PORTABLE_MD.replace("Use when a decision is made.", "For decisions.")
    report = shape.check_files(shape.read_skill(make_skill(tmp_path, md=md, yaml_text=None)))
    assert report["tiers"]["portable"] is False
    assert "fm.description.use_when" in failing(report)


def test_house_style_list_names_only_real_rules():
    rule_ids = {rule.rule_id for rule in shape.skill_check.RULES}
    assert shape.HOUSE_STYLE_RULES <= rule_ids
    assert any(rule.startswith("contract.") for rule in rule_ids)
    assert not shape.is_house_style("fm.description.use_when")


def test_cli_tier_sets_the_exit_code(tmp_path):
    folder = make_skill(tmp_path, md=PORTABLE_MD, yaml_text=None)
    assert cli.main(["check", str(folder)]) == cli.REJECT
    assert cli.main(["check", "--tier", "portable", str(folder)]) == cli.OK
