# Rerunix

Rerunix checks, tests, serves and proves Claude skills. Its one rule: **no theater**. A model may write a script, a fork or a test task, but never a verdict. A verdict counts only if a script re-runs it.

Backlog: Jira project RER. Each sprint is one phase and ships a working slice: engine, CLI and its screen, on real skills.

| Phase | What works at the end |
|---|---|
| 1 Check | `rerunix check` and `rerunix verify` on the index skills, shown in the local app |
| 2 Test | `rerunix test` runs tasks from declared capabilities, 3 runs each, flaky marked |
| 3 Serve | pinned skills over MCP, every load logged, CI fails on drift |
| 4 Impact | PR outcomes per skill, every number reproduced by `recompute.py` |

## Install

```sh
python -m venv .venv && .venv/bin/pip install -e '.[dev]'
```

## rerunix check

Runs Orchestra's skill standard on a skill folder, or on every skill folder below a path.

```sh
rerunix check skills/            # table: pass or reject, with each failing rule
rerunix check --json path/       # full report: every rule, the skill's sha256, the rules commit
rerunix check --tools tools.json path/   # also check that named tools are real
```

The rules are Orchestra's `skill_check.py`, copied byte for byte into `src/rerunix/vendor/orchestra/`. `SOURCE.json` records the Orchestra commit and each file's sha256, and a test fails if a copy changes. Rerunix adds no rule.

Each skill gets two verdicts:

- **full**: Orchestra's own verdict, every rule.
- **portable**: the same rules minus Orchestra house style (`## Why`, `## When`, `skill.yaml` and its contract rules). Use it to rank third-party skills. The list is `HOUSE_STYLE_RULES` in `src/rerunix/shape.py`.

`--tier full|portable` picks the verdict that sets the exit code (default: full). Exit codes: 0 = all pass, 1 = a skill is rejected, 2 = usage error.

## rerunix verify

Accepts a checker script only when it tells good work from bad.

```sh
rerunix verify examples/use-when-line/check_use_when.py \
  --good examples/use-when-line/good \
  --bad examples/use-when-line/bad \
  --mutants examples/use-when-line/mutants
```

- The checker runs as `checker <fixture>`. Exit 0 means the fixture passes.
- Every good fixture must exit 0. Every bad fixture and mutant must exit non-zero.
- Each case runs 3 times. Different answers across runs = flaky = reject. A timeout never counts as a kill.
- No good fixture, or no bad fixture or mutant, = reject: there is no evidence.

## Tests

```sh
.venv/bin/pytest -q
```
