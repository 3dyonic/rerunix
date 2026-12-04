"""The shape gate: Orchestra's skill check, run on a skill folder on disk (RER-5).

The rules are Orchestra's own skill_check.py, vendored byte for byte with its
source commit in vendor/orchestra/SOURCE.json. This module only reads the files
and hands them to check_skill; it adds no rule and changes no verdict.
"""

from __future__ import annotations

import hashlib
import json
import sys
from dataclasses import dataclass
from pathlib import Path

VENDOR = Path(__file__).parent / "vendor" / "orchestra"

# The vendored modules import each other by top-level name (skill_text, yaml_text).
# Putting their folder on the path keeps the files identical to Orchestra's.
if str(VENDOR) not in sys.path:
    sys.path.insert(0, str(VENDOR))

import skill_check  # noqa: E402
import skill_text  # noqa: E402

ToolNames = skill_check.ToolNames


@dataclass(frozen=True)
class SkillFiles:
    folder: Path
    skill_md: str
    skill_yaml: str | None


def source() -> dict:
    """The Orchestra commit and file hashes that the rules came from."""
    return json.loads((VENDOR / "SOURCE.json").read_text())


def vendor_drift() -> list[str]:
    """The vendored files whose sha256 no longer matches SOURCE.json."""
    want = source()["files"]
    return [
        name for name, digest in want.items()
        if hashlib.sha256((VENDOR / name).read_bytes()).hexdigest() != digest
    ]


def read_skill(folder: Path) -> SkillFiles:
    """Read SKILL.md and, when present, skill.yaml. Raises FileNotFoundError without SKILL.md."""
    skill_md = (folder / "SKILL.md").read_text(encoding="utf-8")
    yaml_path = folder / "skill.yaml"
    skill_yaml = yaml_path.read_text(encoding="utf-8") if yaml_path.is_file() else None
    return SkillFiles(folder=folder, skill_md=skill_md, skill_yaml=skill_yaml)


def check_files(files: SkillFiles, tools: ToolNames | None = None) -> dict:
    """{skill, path, sha256, valid, checks, source}: Orchestra's verdict for one skill."""
    contract, contract_error = skill_text.parse_contract(files.skill_yaml)
    result = skill_check.check_skill(
        files.skill_md,
        files.folder.name,
        contract,
        tools,
        contract_error=contract_error,
    )
    digest = hashlib.sha256(files.skill_md.encode("utf-8"))
    if files.skill_yaml is not None:
        digest.update(b"\0" + files.skill_yaml.encode("utf-8"))
    return {
        "skill": files.folder.name,
        "path": str(files.folder),
        "sha256": digest.hexdigest(),
        "valid": result["valid"],
        "checks": result["checks"],
        "source": {"repo": source()["repo"], "commit": source()["commit"]},
    }


def find_skills(path: Path) -> list[Path]:
    """The skill folders at path: the folder itself if it has SKILL.md, else every folder below with one."""
    if (path / "SKILL.md").is_file():
        return [path]
    return sorted(p.parent for p in path.rglob("SKILL.md"))


def load_tool_names(path: Path) -> ToolNames:
    """Tool names from a JSON file {"core": [...], "known": [...]}. Without it the tool rules are not_set."""
    data = json.loads(path.read_text())
    core = frozenset(data.get("core", []))
    return ToolNames(core=core, known=core | frozenset(data.get("known", [])))
