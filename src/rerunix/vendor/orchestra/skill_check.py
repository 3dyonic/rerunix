"""The one skill check (ORC-121): every rule a SKILL.md and its skill.yaml must meet, as one list.

check_skill(text, folder, contract, tools) returns {valid, checks[]}. Each check
is {rule_id, section, heading?, required, status, message, detail?}. A skill is
valid when no required check fails; a recommended check never changes that.
The add_skill write path, the Skills pages and CI all read this one list.

Pure: no network and no file reads. The caller passes the SKILL.md text, the
parsed skill.yaml (None when it is missing) and the MCP tool names. Without
tool names, the tool rules are not_set. This module imports no repo module, so
it stays out of the import loop that mcp_server -> skills used to make.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field

from skill_text import (
    MD_LINK,
    plain_words,
    section,
    sections,
    split_front,
    steps,
    tool_leads,
)

SECTIONS = ("frontmatter", "why", "when", "procedure", "done", "example", "contract")
SPEC_KEYS = frozenset({"name", "description", "license", "compatibility", "metadata", "allowed-tools"})
CONTRACT_REQUIRED = ("name", "version", "owner", "status", "vertical", "lessons_home", "tools", "scripts")
CONTRACT_KEYS = frozenset(CONTRACT_REQUIRED) | {
    "featured", "wave", "triggers", "input_schema", "response_schema", "preconditions",
    "stop_rules", "budget", "acceptance", "ci_floor", "track_record",
}
STATUSES = ("draft", "active", "flagged", "retired")
VERTICALS = ("core", "delivery", "design", "engineering", "ops", "product")
TRACK_RECORD_KEYS = {
    "window_runs": int, "min_runs": int, "min_pass_rate": float, "max_fail_streak": int, "max_corrections_7d": int,
}
ACCEPTANCE_KINDS = frozenset({
    "envelope_schema", "response_schema", "evidence_resolves", "tools_within_allowlist", "probe", "claim_consistent",
})
REQUIRED_KINDS = ("envelope_schema", "response_schema", "evidence_resolves", "tools_within_allowlist")
REALITY_KINDS = frozenset({"probe", "claim_consistent"})
SERVER_PROBES = frozenset({"code", "orchestra", "url_expect", "copy_rules"})
CLIENT_ONLY_EVIDENCE = frozenset({"file", "command"})  # evidence.resolve marks these not_run on the server
DESCRIPTION_WORDS = 25
BODY_TOKENS = 800
INSTRUCTION_WORDS = 20
DONE_HEADINGS = ("Before you say done", "Done", "Check")

_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_SEMVER = re.compile(r"^\d+\.\d+\.\d+$")
_RESERVED = ("anthropic", "claude")
_TICK = re.compile(r"`([a-z][a-z0-9_]*)(?:\([^`]*)?`")
_HEADING = re.compile(r"^#{1,6}\s+\S", re.MULTILINE)
_WHEN_FIRES = re.compile(r"When a When item fires", re.IGNORECASE)
_LIVE_EXTRACT = re.compile(r"server extracts|extracts the decisions|new records appear with nobody asking", re.IGNORECASE)
_LIBRARY_NAMES = {
    "knowledge-ops": ("knowledge-ops", "knowledge ops"),
    "learning-loop": ("learning-loop", "learning loop"),
    "build-brief": ("build-brief", "build brief"),
    "orchestra-ui": ("orchestra-ui", "orchestra ui"),
    "writing-style": ("writing-style", "writing style"),
    "multi-agent-delegation": ("multi-agent-delegation", "multi-agent delegation"),
    "verify-live": ("verify-live", "verify live"),
    "open-ux": ("open-ux", "open ux"),
}


@dataclass(frozen=True)
class ToolNames:
    """The MCP tools the server registers: core (plain /mcp) and every known name."""

    core: frozenset[str]
    known: frozenset[str]


@dataclass(frozen=True)
class Skill:
    """One skill, parsed once for every rule."""

    folder: str
    front: dict | None
    front_error: str | None
    body: str
    contract: dict | None
    contract_error: str | None
    tools: ToolNames | None
    text: str = field(repr=False)


@dataclass(frozen=True)
class Result:
    status: str  # pass | fail | not_set
    message: str = ""
    detail: str | None = None
    heading: str | None = None


@dataclass(frozen=True)
class Rule:
    rule_id: str
    section: str
    required: bool
    text: str  # the rule in plain words, shown when it passes or does not apply
    fn: Callable[[Skill], list[Result]]


def _budget(skill: Skill, key: str, default: int) -> int:
    budget = (skill.contract or {}).get("budget")
    value = budget.get(key) if isinstance(budget, dict) else None
    return value if isinstance(value, int) and value > 0 else default


def _contract_tools(skill: Skill) -> list:
    tools = (skill.contract or {}).get("tools")
    return tools if isinstance(tools, list) else []


def _acceptance(skill: Skill) -> list[dict]:
    items = (skill.contract or {}).get("acceptance")
    return [a for a in items if isinstance(a, dict)] if isinstance(items, list) else []


# -- rule helpers ----------------------------------------------------------------


def _ok() -> list[Result]:
    return [Result("pass")]


def _na(message: str = "") -> list[Result]:
    return [Result("not_set", message)]


def _bad(message: str, detail: str | None = None) -> list[Result]:
    return [Result("fail", message, detail)]


def _check(is_ok: bool, message: str, detail: str | None = None) -> list[Result]:
    return _ok() if is_ok else _bad(message, detail)


def _needs_front(fn: Callable[[Skill, dict], list[Result]]) -> Callable[[Skill], list[Result]]:
    return lambda skill: _na("no front matter to check") if skill.front is None else fn(skill, skill.front)


def _needs_contract(fn: Callable[[Skill, dict], list[Result]]) -> Callable[[Skill], list[Result]]:
    return lambda skill: _na("no skill.yaml to check") if skill.contract is None else fn(skill, skill.contract)


def _needs_acceptance(fn: Callable[[Skill, list[dict]], list[Result]]) -> Callable[[Skill], list[Result]]:
    def run(skill: Skill) -> list[Result]:
        items = _acceptance(skill)
        return _na("the skill has no acceptance checks") if not items else fn(skill, items)

    return run


def _needs_tools(fn: Callable[[Skill, ToolNames], list[Result]]) -> Callable[[Skill], list[Result]]:
    return lambda skill: _na("the server tool list is not loaded") if skill.tools is None else fn(skill, skill.tools)


def _only_for(folder: str, fn: Callable[[Skill], list[Result]]) -> Callable[[Skill], list[Result]]:
    return lambda skill: fn(skill) if skill.folder == folder else _na(f"applies to {folder} only")


# -- frontmatter -----------------------------------------------------------------


def _fm_present(skill: Skill) -> list[Result]:
    return _check(skill.front is not None, skill.front_error or "")


def _fm_keys(skill: Skill, front: dict) -> list[Result]:
    extra = sorted(set(front) - SPEC_KEYS)
    return _check(
        not extra,
        "front matter keys must be name, description, license, compatibility, metadata, allowed-tools -- not "
        + ", ".join(extra) + " (put tools and scripts in skill.yaml)",
    )


def _fm_name_format(skill: Skill, front: dict) -> list[Result]:
    name = str(front.get("name") or "")
    return _check(bool(_NAME_RE.match(name)), f"name {name!r} must be lowercase letters, numbers and hyphens, at most 64 characters")


def _fm_name_reserved(skill: Skill, front: dict) -> list[Result]:
    name = str(front.get("name") or "")
    return _check(not any(word in name for word in _RESERVED), "name must not contain anthropic or claude")


def _fm_name_folder(skill: Skill, front: dict) -> list[Result]:
    name = str(front.get("name") or "")
    return _check(name == skill.folder, f"name {name!r} must match the folder {skill.folder!r}")


def _fm_no_xml(skill: Skill, front: dict) -> list[Result]:
    text = str(front.get("name") or "") + str(front.get("description") or "")
    return _check("<" not in text, "name and description must not contain XML tags")


def _fm_description(skill: Skill, front: dict) -> list[Result]:
    return _check(bool(str(front.get("description") or "").strip()), "description must not be empty")


def _fm_description_words(skill: Skill, front: dict) -> list[Result]:
    limit = _budget(skill, "description_words", DESCRIPTION_WORDS)
    count = len(str(front.get("description") or "").split())
    return _check(count <= limit, f"description is {count} words; at most {limit}")


def _fm_use_when(skill: Skill, front: dict) -> list[Result]:
    description = str(front.get("description") or "")
    return _check("use when" in description.lower(), 'description must say when to use the skill ("Use when ...")')


def _fm_version(skill: Skill) -> list[Result]:
    if skill.front is None or skill.contract is None:
        return _na("needs both the front matter and skill.yaml")
    metadata = skill.front.get("metadata")
    version = str(metadata.get("version", "")) if isinstance(metadata, dict) else ""
    want = str(skill.contract.get("version", ""))
    return _check(version == want, f"metadata.version is {version!r}; skill.yaml version is {want!r}")


# -- body: why, when, procedure, done, example ----------------------------------------------


def _why_present(skill: Skill) -> list[Result]:
    return _check(section(skill.body, "Why") is not None, "the body must have a ## Why heading")


def _why_need(skill: Skill) -> list[Result]:
    why = section(skill.body, "Why")
    if why is None:
        return _na("no ## Why section")
    return _check(not re.search(r"confirm", why, re.IGNORECASE), "Why states the need; it does not state who confirms")


def _when_present(skill: Skill) -> list[Result]:
    return _check(section(skill.body, "When") is not None, "the body must have a ## When heading")


def _when_trigger(skill: Skill) -> list[Result]:
    return _check(not _WHEN_FIRES.search(skill.body), 'name the real trigger, not "When a When item fires"')


def _body_present(skill: Skill) -> list[Result]:
    return _check(bool(skill.body.strip()), "the body must not be empty")


def _body_heading(skill: Skill) -> list[Result]:
    return _check(bool(_HEADING.search(skill.body)), "the body must have a Markdown heading")


def _body_insight(skill: Skill) -> list[Result]:
    return _check(section(skill.body, "Insight") is None, "the body must not have a ## Insight heading")


def _body_tokens(skill: Skill) -> list[Result]:
    limit = _budget(skill, "body_tokens", BODY_TOKENS)
    tokens = int(len(skill.body.split()) * 1.35)
    return _check(tokens <= limit, f"the body is about {tokens} tokens; at most {limit}")


def _step_words(skill: Skill) -> list[Result]:
    """One result per section that has numbered steps, so the page shows each section's state."""
    out = []
    for heading, text in sections(skill.body):
        long = [(n, line) for n, line in steps(text) if plain_words(line) > INSTRUCTION_WORDS]
        if not steps(text):
            continue
        if long:
            n, line = long[0]
            message = f"step {n} is {plain_words(line)} words; at most {INSTRUCTION_WORDS}"
            out.append(Result("fail", message, line[:120], heading))
        else:
            out.append(Result("pass", heading=heading))
    return out or _na("the body has no numbered steps")


def _tools_core(skill: Skill, names: ToolNames) -> list[Result]:
    bad = [str(t) for t in _contract_tools(skill) if not isinstance(t, str) or t not in names.core]
    return _check(
        not bad,
        f"{', '.join(bad)} not a core tool; list core tools in tools, and name others with /mcp?tools=all",
    )


def _tools_lead(skill: Skill, names: ToolNames) -> list[Result]:
    leads = {name for _, name in tool_leads(skill.body)}
    missing = [t for t in _contract_tools(skill) if isinstance(t, str) and t in names.core and t not in leads]
    return _check(not missing, f"{', '.join(missing)} in tools but no step starts with **`tool`.**")


def _tools_all(skill: Skill, names: ToolNames) -> list[Result]:
    named = sorted({n for n in _TICK.findall(skill.body) if n in names.known and n not in names.core})
    ok = not named or "tools=all" in skill.text
    return _check(ok, f"{', '.join(named)} not a core tool; say /mcp?tools=all in this skill")


def _extract_flag(skill: Skill) -> list[Result]:
    flagged = "orchestraextract" in re.sub(r"[^a-z0-9]", "", skill.body.lower())
    ok = not _LIVE_EXTRACT.search(skill.body) or flagged
    return _check(ok, "name ORCHESTRA_EXTRACT when you say extract writes")


def _prose(body: str) -> str:
    """The body without fenced code and URLs: a URL such as open-ux.dev names no skill."""
    body = re.sub(r"```.*?```", " ", body, flags=re.DOTALL)
    return re.sub(r"https?://\S+", " ", body)


def _skill_link(skill: Skill) -> list[Result]:
    lower = _prose(skill.body).lower()
    linked = " ".join(url for _, url in MD_LINK.findall(skill.body)).lower()
    unlinked = [
        name
        for name, aliases in _LIBRARY_NAMES.items()
        if name != skill.folder
        and any(re.search(rf"\b{re.escape(alias)}\b", lower) for alias in aliases)
        and "skill.md" not in linked
    ]
    return _check(not unlinked, f"{', '.join(unlinked)} named with no Markdown link to a SKILL.md")


def _knowledge_ops(word: str, message: str) -> Callable[[Skill], list[Result]]:
    def run(skill: Skill) -> list[Result]:
        squashed = re.sub(r"[^a-z0-9]", "", skill.body.lower())
        return _check(all(w in squashed for w in word.split()), message)

    return _only_for("knowledge-ops", run)


def _heading_present(titles: tuple[str, ...], message: str) -> Callable[[Skill], list[Result]]:
    def run(skill: Skill) -> list[Result]:
        found = any(section(skill.body, title) is not None for title in titles)
        return _ok() if found else _na(message)

    return run


# -- contract (skill.yaml) ---------------------------------------------------------


def _contract_present(skill: Skill) -> list[Result]:
    if skill.contract is not None:
        return _ok()
    return _bad(skill.contract_error or "the skill has no skill.yaml next to SKILL.md", skill.contract_error)


def _contract_required(skill: Skill, contract: dict) -> list[Result]:
    missing = [key for key in CONTRACT_REQUIRED if key not in contract]
    return _check(not missing, "skill.yaml is missing " + ", ".join(missing))


def _contract_known(skill: Skill, contract: dict) -> list[Result]:
    extra = sorted(set(contract) - CONTRACT_KEYS)
    return _check(not extra, "skill.yaml has unknown keys: " + ", ".join(extra))


def _contract_name(skill: Skill, contract: dict) -> list[Result]:
    return _check(contract.get("name") == skill.folder, f"skill.yaml name must be the folder {skill.folder!r}")


def _contract_version(skill: Skill, contract: dict) -> list[Result]:
    version = str(contract.get("version", ""))
    return _check(bool(_SEMVER.match(version)), f"version {version!r} must be semver (1.2.3)")


def _contract_status(skill: Skill, contract: dict) -> list[Result]:
    return _check(contract.get("status") in STATUSES, "status must be one of " + ", ".join(STATUSES))


def _contract_lessons_home(skill: Skill, contract: dict) -> list[Result]:
    want = f"skill:{skill.folder}"
    return _check(contract.get("lessons_home") == want, f"lessons_home must be {want}")


def _contract_tools_list(skill: Skill, contract: dict) -> list[Result]:
    tools = contract.get("tools")
    ok = isinstance(tools, list) and all(isinstance(t, str) for t in tools)
    return _check(ok, "tools must be a list of tool names (it may be empty)")


def _contract_scripts_list(skill: Skill, contract: dict) -> list[Result]:
    scripts = contract.get("scripts")
    ok = isinstance(scripts, list) and all(isinstance(s, str) or (isinstance(s, dict) and s.get("path")) for s in scripts)
    return _check(ok, "scripts must be a list of paths or {path} items (it may be empty)")


def _contract_vertical(skill: Skill, contract: dict) -> list[Result]:
    return _check(contract.get("vertical") in VERTICALS, "vertical must be one of " + ", ".join(VERTICALS))


def _contract_featured(skill: Skill, contract: dict) -> list[Result]:
    return _check(contract.get("featured", True) is True, "featured may only be true; leave it out otherwise")


def _contract_track_record(skill: Skill, contract: dict) -> list[Result]:
    record = contract.get("track_record")
    if record is None:
        return _na("no track_record: the defaults apply")
    if not isinstance(record, dict):
        return _bad("track_record must be a mapping")
    bad = [
        key for key, value in record.items()
        if key not in TRACK_RECORD_KEYS or not isinstance(value, (int, float)) or isinstance(value, bool)
    ]
    return _check(not bad, "track_record keys must be " + ", ".join(TRACK_RECORD_KEYS) + " with numbers; not " + ", ".join(bad))


def _acceptance_present(skill: Skill) -> list[Result]:
    return _ok() if _acceptance(skill) else _na("the skill has no acceptance checks yet")


def _acc_known(skill: Skill, items: list[dict]) -> list[Result]:
    bad = [str(a.get("id")) for a in items if a.get("kind") not in ACCEPTANCE_KINDS]
    bad += [
        str(a.get("id")) for a in items
        if a.get("kind") == "probe" and a.get("where") == "server"
        and (a.get("params") or {}).get("server") not in SERVER_PROBES
    ]
    return _check(not bad, "unknown check kind or server probe in " + ", ".join(bad))


def _acc_required(skill: Skill, items: list[dict]) -> list[Result]:
    missing = [kind for kind in REQUIRED_KINDS if kind not in {a.get("kind") for a in items}]
    return _check(not missing, "acceptance lacks " + ", ".join(missing))


def _acc_reality(skill: Skill, items: list[dict]) -> list[Result]:
    ok = bool({a.get("kind") for a in items} & REALITY_KINDS)
    return _check(ok, "acceptance needs an outcome-vs-reality check (probe or claim_consistent)")


def _acc_lesson(skill: Skill, items: list[dict]) -> list[Result]:
    bad = [str(a.get("id")) for a in items if not (a.get("on_fail_lesson") or {}).get("guideline")]
    return _check(not bad, "no on_fail_lesson guideline on " + ", ".join(bad))


def _acc_where(skill: Skill, items: list[dict]) -> list[Result]:
    bad = [str(a.get("id")) for a in items if a.get("where") not in ("server", "client")]
    return _check(not bad, "where must be server or client on " + ", ".join(bad))


def _acc_not_all_client(skill: Skill, items: list[dict]) -> list[Result]:
    ok = any(a.get("where") == "server" for a in items)
    return _check(ok, "at least one acceptance check must run on the server")


def _acc_no_server_command(skill: Skill, items: list[dict]) -> list[Result]:
    bad = [
        str(a.get("id")) for a in items
        if (a.get("params") or {}).get("command") and a.get("where") != "client"
    ]
    return _check(not bad, "a probe with a command runs on the client; the server never runs skill scripts: " + ", ".join(bad))


def _acc_client_evidence(skill: Skill, items: list[dict]) -> list[Result]:
    """file and command evidence lives on the agent's machine: a server check of it is not_run forever."""
    bad = []
    for a in items:
        if a.get("kind") != "evidence_resolves":
            continue
        kinds = (a.get("params") or {}).get("kinds")
        if isinstance(kinds, list) and kinds and set(kinds) <= CLIENT_ONLY_EVIDENCE and a.get("where") != "client":
            bad.append(str(a.get("id")))
    return _check(not bad, "file and command evidence is client-only; set where: client on " + ", ".join(bad))


# -- the registry ------------------------------------------------------------------


RULES: tuple[Rule, ...] = (
    Rule("fm.present", "frontmatter", True, "The file starts with YAML front matter, as a mapping.", _fm_present),
    Rule("fm.keys.spec_only", "frontmatter", True, "Front matter keys are only the Agent Skills spec keys.", _needs_front(_fm_keys)),
    Rule("fm.name.format", "frontmatter", True, "name uses a-z, 0-9 and -, at most 64 characters.", _needs_front(_fm_name_format)),
    Rule("fm.name.reserved", "frontmatter", True, "name has no reserved word (anthropic, claude).", _needs_front(_fm_name_reserved)),
    Rule("fm.name.matches_folder", "frontmatter", True, "name is the folder name.", _needs_front(_fm_name_folder)),
    Rule("fm.no_xml", "frontmatter", True, "name and description have no XML tags.", _needs_front(_fm_no_xml)),
    Rule("fm.description.present", "frontmatter", True, "description is not empty.", _needs_front(_fm_description)),
    Rule("fm.description.max_words", "frontmatter", True, "description has at most 25 words.", _needs_front(_fm_description_words)),
    Rule("fm.description.use_when", "frontmatter", True, 'description says "Use when".', _needs_front(_fm_use_when)),
    Rule("fm.metadata.version_matches", "frontmatter", True, "metadata.version is the skill.yaml version.", _fm_version),
    Rule("why.present", "why", True, "The body has a ## Why section.", _why_present),
    Rule("why.states_need", "why", True, "Why states the need, not who confirms.", _why_need),
    Rule("when.present", "when", True, "The body has a ## When section.", _when_present),
    Rule("when.real_trigger", "when", True, "When names the real trigger.", _when_trigger),
    Rule("body.present", "procedure", True, "The body is not empty.", _body_present),
    Rule("body.heading", "procedure", True, "The body has a Markdown heading.", _body_heading),
    Rule("body.no_insight", "procedure", True, "The body has no ## Insight section.", _body_insight),
    Rule("body.max_tokens", "procedure", True, "The body fits its token budget.", _body_tokens),
    Rule("procedure.step.max_words", "procedure", True, "Each numbered step has at most 20 words.", _step_words),
    Rule("procedure.tools.core", "procedure", True, "Each listed tool is a core tool.", _needs_tools(_tools_core)),
    Rule("procedure.tools.lead_step", "procedure", True, "Each listed tool starts a step as **`tool`.**", _needs_tools(_tools_lead)),
    Rule("procedure.non_core_needs_tools_all", "procedure", True, "A non-core tool in the body comes with /mcp?tools=all.", _needs_tools(_tools_all)),
    Rule("procedure.extract_flag", "procedure", True, "A claim that extract writes names ORCHESTRA_EXTRACT.", _extract_flag),
    Rule("procedure.skill_link", "procedure", True, "Another skill named in the body has a link to its SKILL.md.", _skill_link),
    Rule("procedure.knowledge_ops.remember", "procedure", True, "knowledge-ops names the in-turn remember path.",
         _knowledge_ops("remember", "knowledge-ops must name the in-turn remember path")),
    Rule("procedure.knowledge_ops.extract", "procedure", True, "knowledge-ops names the session-end extract path.",
         _knowledge_ops("extract", "knowledge-ops must name the session-end extract path")),
    Rule("procedure.knowledge_ops.flag", "procedure", True, "knowledge-ops names the ORCHESTRA_EXTRACT flag.",
         _knowledge_ops("orchestraextract", "knowledge-ops must name the ORCHESTRA_EXTRACT flag")),
    Rule("procedure.knowledge_ops.tickets", "procedure", True, "knowledge-ops names ORC-101 and ORC-102.",
         _knowledge_ops("orc101 orc102", "knowledge-ops must name ORC-101 and ORC-102")),
    Rule("done.present", "done", False, "The body has a ## Before you say done section.",
         _heading_present(DONE_HEADINGS, "no done check section")),
    Rule("example.present", "example", False, "The body has a ## Example section.", _heading_present(("Example",), "no example section")),
    Rule("contract.present", "contract", True, "skill.yaml sits next to SKILL.md and is a mapping.", _contract_present),
    Rule("contract.keys.required", "contract", True, "skill.yaml has every required key.", _needs_contract(_contract_required)),
    Rule("contract.keys.known", "contract", True, "skill.yaml has only known keys.", _needs_contract(_contract_known)),
    Rule("contract.name.matches_folder", "contract", True, "skill.yaml name is the folder name.", _needs_contract(_contract_name)),
    Rule("contract.version.semver", "contract", True, "version is semver.", _needs_contract(_contract_version)),
    Rule("contract.status.known", "contract", True, "status is draft, active, flagged or retired.", _needs_contract(_contract_status)),
    Rule("contract.lessons_home", "contract", True, "lessons_home is skill:<name>.", _needs_contract(_contract_lessons_home)),
    Rule("contract.tools.list", "contract", True, "tools is a list of names.", _needs_contract(_contract_tools_list)),
    Rule("contract.scripts.list", "contract", True, "scripts is a list.", _needs_contract(_contract_scripts_list)),
    Rule("contract.vertical.known", "contract", True, "vertical is one of the six verticals.", _needs_contract(_contract_vertical)),
    Rule("contract.featured.bool", "contract", True, "featured is true or left out.", _needs_contract(_contract_featured)),
    Rule("contract.track_record.keys", "contract", False, "track_record uses the known keys.", _needs_contract(_contract_track_record)),
    Rule("contract.acceptance.present", "contract", False, "The skill has acceptance checks.", _acceptance_present),
    Rule("contract.acceptance.kinds.known", "contract", True, "Each acceptance check is a known kind.", _needs_acceptance(_acc_known)),
    Rule("contract.acceptance.kinds.required", "contract", True, "Acceptance has the four required kinds.", _needs_acceptance(_acc_required)),
    Rule("contract.acceptance.reality_check", "contract", True, "Acceptance has a probe or claim_consistent check.", _needs_acceptance(_acc_reality)),
    Rule("contract.acceptance.on_fail_lesson", "contract", True, "Each acceptance check has an on_fail_lesson.", _needs_acceptance(_acc_lesson)),
    Rule("contract.acceptance.where", "contract", True, "Each acceptance check says where it runs.", _needs_acceptance(_acc_where)),
    Rule("contract.acceptance.not_all_client", "contract", True, "At least one acceptance check runs on the server.", _needs_acceptance(_acc_not_all_client)),
    Rule("contract.acceptance.client_only_evidence", "contract", True, "Evidence of kind file or command is checked where: client.", _needs_acceptance(_acc_client_evidence)),
    Rule("contract.acceptance.no_server_command", "contract", True, "The server never runs a skill script.", _needs_acceptance(_acc_no_server_command)),
)


def check_skill(text: str, folder: str, contract: dict | None, tools: ToolNames | None = None, *, contract_error: str | None = None) -> dict:
    """{valid, checks}: every rule, run once. valid = no required check fails."""
    front, front_error, body = split_front(text)
    skill = Skill(folder, front, front_error, body, contract, contract_error, tools, text)
    checks = []
    for rule in RULES:
        try:
            results = rule.fn(skill)
        except Exception as err:  # noqa: BLE001 - a crashing rule is a failed rule, never a pass
            results = [Result("fail", f"the check crashed: {type(err).__name__}: {err}")]
        for result in results:
            check = {
                "rule_id": rule.rule_id,
                "section": rule.section,
                "required": rule.required,
                "status": result.status,
                "message": result.message if result.status == "fail" and result.message else rule.text,
            }
            if result.heading:
                check["heading"] = result.heading
            if result.detail:
                check["detail"] = result.detail
            checks.append(check)
    valid = not any(c["required"] and c["status"] == "fail" for c in checks)
    return {"valid": valid, "checks": checks}


def required_fails(result: dict) -> list[str]:
    """The messages of the required checks that fail: what a refusal lists."""
    return [c["message"] for c in result["checks"] if c["required"] and c["status"] == "fail"]
