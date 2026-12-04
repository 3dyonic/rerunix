"""verify_script: the verdict comes from exit codes, and a surviving mutant or a flaky case rejects."""

from __future__ import annotations

from pathlib import Path

from rerunix import cli, verify_script

REPO = Path(__file__).resolve().parents[1]
EXAMPLE = REPO / "examples" / "use-when-line"

# Passes a fixture whose text contains "good"; fails anything else.
CHECKER = "import sys\nraise SystemExit(0 if 'good' in open(sys.argv[1]).read() else 1)\n"


def setup(tmp_path: Path, good: dict, bad: dict, checker: str = CHECKER) -> tuple[Path, Path, Path]:
    script = tmp_path / "checker.py"
    script.write_text(checker)
    for kind, files in (("good", good), ("bad", bad)):
        folder = tmp_path / kind
        folder.mkdir()
        for name, text in files.items():
            (folder / name).write_text(text)
    return script, tmp_path / "good", tmp_path / "bad"


def test_accepts_a_checker_that_tells_good_from_bad(tmp_path):
    script, good, bad = setup(tmp_path, {"a.txt": "good"}, {"b.txt": "bad"})
    report = verify_script.verify(checker=script, good=good, bad=bad)
    assert report["verdict"] == "accept"
    assert report["summary"] == {"good_passed": 1, "good_total": 1, "killed": 1, "to_kill": 1}
    assert all(o["exit_codes"] == [0, 0, 0] or o["exit_codes"] == [1, 1, 1] for o in report["outcomes"])


def test_rejects_when_a_good_fixture_fails(tmp_path):
    script, good, bad = setup(tmp_path, {"a.txt": "fine"}, {"b.txt": "bad"})
    report = verify_script.verify(checker=script, good=good, bad=bad)
    assert report["verdict"] == "reject"
    assert any("good fixture a.txt failed" in r for r in report["reasons"])


def test_rejects_when_a_mutant_survives(tmp_path):
    script, good, bad = setup(tmp_path, {"a.txt": "good"}, {"b.txt": "bad"})
    mutants = tmp_path / "mutants"
    mutants.mkdir()
    (mutants / "m.txt").write_text("still says good")  # the checker passes it: it survives
    report = verify_script.verify(checker=script, good=good, bad=bad, mutants=mutants)
    assert report["verdict"] == "reject"
    assert report["summary"]["killed"] == 1 and report["summary"]["to_kill"] == 2
    assert any("mutant m.txt survived" in r for r in report["reasons"])


def test_rejects_a_flaky_checker(tmp_path):
    # Flips its answer on each run by keeping a counter file next to itself.
    flaky = (
        "import sys, pathlib\n"
        "p = pathlib.Path(sys.argv[0]).with_suffix('.count')\n"
        "n = int(p.read_text()) if p.exists() else 0\n"
        "p.write_text(str(n + 1))\n"
        "raise SystemExit(n % 2)\n"
    )
    script, good, bad = setup(tmp_path, {"a.txt": "good"}, {}, checker=flaky)
    report = verify_script.verify(checker=script, good=good, bad=bad, rounds=2)
    assert report["verdict"] == "reject"
    assert any("flaky" in r for r in report["reasons"])


def test_rejects_without_evidence_on_both_sides(tmp_path):
    script, good, bad = setup(tmp_path, {"a.txt": "good"}, {})
    report = verify_script.verify(checker=script, good=good, bad=bad)
    assert report["verdict"] == "reject"
    assert any("no bad fixture or mutant" in r for r in report["reasons"])


def test_a_timeout_never_counts_as_a_kill(tmp_path):
    slow = "import time\ntime.sleep(5)\n"
    script, good, bad = setup(tmp_path, {"a.txt": "good"}, {"b.txt": "bad"}, checker=slow)
    report = verify_script.verify(checker=script, good=good, bad=bad, rounds=1, timeout=0.5)
    assert report["verdict"] == "reject"
    assert report["summary"]["killed"] == 0
    assert all(o["status"] == "timeout" for o in report["outcomes"])


def test_the_example_checker_is_accepted_and_the_cli_agrees():
    args = [
        "verify", str(EXAMPLE / "check_use_when.py"),
        "--good", str(EXAMPLE / "good"), "--bad", str(EXAMPLE / "bad"), "--mutants", str(EXAMPLE / "mutants"),
    ]
    assert cli.main(args) == cli.OK


def test_cli_rejects_missing_inputs_as_usage_errors(tmp_path):
    assert cli.main(["verify", str(tmp_path / "nope.py"), "--good", str(tmp_path)]) == cli.USAGE
    assert cli.main(["verify", str(EXAMPLE / "check_use_when.py"), "--good", str(tmp_path), "--rounds", "0"]) == cli.USAGE
