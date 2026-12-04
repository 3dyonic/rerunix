"""verify_script: accept a checker script only when it tells good from bad (RER-7).

A checker is a script run as `checker <fixture>`. Exit 0 means the fixture passes.
- Every good fixture must exit 0.
- Every bad fixture and every mutant must exit non-zero (the checker "kills" it).
- The whole run repeats; any disagreement between rounds is flaky, and flaky is reject.
The verdict comes from exit codes only. A model may write the checker and the
fixtures; it never writes this verdict.
"""

from __future__ import annotations

import hashlib
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path

GOOD = "good"
BAD = "bad"
MUTANT = "mutant"


@dataclass(frozen=True)
class Case:
    kind: str  # good | bad | mutant
    path: Path

    @property
    def wants_pass(self) -> bool:
        return self.kind == GOOD


@dataclass(frozen=True)
class Outcome:
    kind: str
    fixture: str
    sha256: str
    exit_codes: list[int | None]  # one per round; None = timed out
    expected: str  # "exit 0" or "exit non-zero"
    status: str  # ok | wrong | flaky | timeout
    seconds: float


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def checker_command(checker: Path) -> list[str]:
    """A .py checker runs in isolated mode with this interpreter; anything else runs as an executable."""
    if checker.suffix == ".py":
        return [sys.executable, "-I", str(checker)]
    return [str(checker)]


def run_once(command: list[str], fixture: Path, timeout: float) -> int | None:
    """The checker's exit code on one fixture, or None when it timed out."""
    try:
        done = subprocess.run(
            [*command, str(fixture)],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return None
    return done.returncode


def judge(case: Case, codes: list[int | None]) -> str:
    """ok, wrong, flaky or timeout, from the exit codes alone."""
    if any(code is None for code in codes):
        return "timeout"
    passed = {code == 0 for code in codes}
    if len(passed) > 1:
        return "flaky"
    return "ok" if passed.pop() == case.wants_pass else "wrong"


def collect(folder: Path | None, kind: str) -> list[Case]:
    if folder is None:
        return []
    return [Case(kind, p) for p in sorted(folder.iterdir()) if p.is_file() and not p.name.startswith(".")]


def verify(
    *,
    checker: Path,
    good: Path,
    bad: Path | None = None,
    mutants: Path | None = None,
    rounds: int = 3,
    timeout: float = 30.0,
) -> dict:
    """Run the checker on every case, `rounds` times, and return the verdict with each outcome."""
    cases = collect(good, GOOD) + collect(bad, BAD) + collect(mutants, MUTANT)
    command = checker_command(checker)
    outcomes = []
    for case in cases:
        start = time.monotonic()
        codes = [run_once(command, case.path, timeout) for _ in range(rounds)]
        outcomes.append(Outcome(
            kind=case.kind,
            fixture=str(case.path),
            sha256=sha256_file(case.path),
            exit_codes=codes,
            expected="exit 0" if case.wants_pass else "exit non-zero",
            status=judge(case, codes),
            seconds=round(time.monotonic() - start, 3),
        ))
    reasons = reject_reasons(cases, outcomes)
    killed = [o for o in outcomes if o.kind != GOOD and o.status == "ok"]
    return {
        "verdict": "reject" if reasons else "accept",
        "reasons": reasons,
        "checker": {"path": str(checker), "sha256": sha256_file(checker)},
        "rounds": rounds,
        "summary": {
            "good_passed": sum(o.kind == GOOD and o.status == "ok" for o in outcomes),
            "good_total": sum(o.kind == GOOD for o in outcomes),
            "killed": len(killed),
            "to_kill": sum(o.kind != GOOD for o in outcomes),
        },
        "outcomes": [asdict(o) for o in outcomes],
    }


def reject_reasons(cases: list[Case], outcomes: list[Outcome]) -> list[str]:
    """Why the checker is rejected. Empty means accept."""
    reasons = []
    if not any(c.kind == GOOD for c in cases):
        reasons.append("no good fixture: nothing shows the checker passes good work")
    if not any(c.kind != GOOD for c in cases):
        reasons.append("no bad fixture or mutant: nothing shows the checker catches bad work")
    for o in outcomes:
        name = Path(o.fixture).name
        if o.status == "wrong" and o.kind == GOOD:
            reasons.append(f"good fixture {name} failed (exit {o.exit_codes[0]})")
        elif o.status == "wrong":
            reasons.append(f"{o.kind} {name} survived: the checker passed it")
        elif o.status == "flaky":
            reasons.append(f"{o.kind} {name} is flaky: exit codes {o.exit_codes} across rounds")
        elif o.status == "timeout":
            reasons.append(f"{o.kind} {name} timed out")
    return reasons
