"""rerunix: the command line. Each command checks its input, calls one engine function and prints.

Exit codes: 0 = every verdict passes, 1 = a verdict rejects, 2 = usage or input error.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from rerunix import shape, verify_script

OK, REJECT, USAGE = 0, 1, 2


def _word(ok: bool) -> str:
    return "pass" if ok else "reject"


def _print_check(report: dict, verbose: bool) -> None:
    fails = [c for c in report["checks"] if c["status"] == "fail" and c["required"]]
    tiers = report["tiers"]
    print(
        f"full {_word(tiers[shape.FULL]):6}  portable {_word(tiers[shape.PORTABLE]):6}  "
        f"{report['skill']}  ({len(fails)} required fails)"
    )
    for c in fails if not verbose else [c for c in report["checks"] if c["status"] != "pass"]:
        mark = "FAIL" if c["status"] == "fail" else "n/a "
        scope = " [house style]" if c["house_style"] else ""
        print(f"        {mark} {c['rule_id']}{scope}: {c['message']}")


def cmd_check(args: argparse.Namespace) -> int:
    tools = shape.load_tool_names(Path(args.tools)) if args.tools else None
    folders = []
    for raw in args.paths:
        path = Path(raw)
        if not path.exists():
            print(f"rerunix check: {path} does not exist", file=sys.stderr)
            return USAGE
        found = shape.find_skills(path)
        if not found:
            print(f"rerunix check: no SKILL.md in or below {path}", file=sys.stderr)
            return USAGE
        folders.extend(found)
    reports = [shape.check_files(shape.read_skill(f), tools) for f in folders]
    if args.json:
        json.dump({"source": shape.source(), "reports": reports}, sys.stdout, indent=2)
        print()
    else:
        for report in reports:
            _print_check(report, args.verbose)
        src = shape.source()
        full = sum(r["tiers"][shape.FULL] for r in reports)
        portable = sum(r["tiers"][shape.PORTABLE] for r in reports)
        print(
            f"\nfull: {full} of {len(reports)} pass. portable: {portable} of {len(reports)} pass. "
            f"Exit code follows {args.tier}. Rules: {src['repo']}@{src['commit'][:12]}"
        )
    return OK if all(r["tiers"][args.tier] for r in reports) else REJECT


def cmd_verify(args: argparse.Namespace) -> int:
    for label, raw in (("checker", args.checker), ("--good", args.good)):
        if not Path(raw).exists():
            print(f"rerunix verify: {label} {raw} does not exist", file=sys.stderr)
            return USAGE
    for label, raw in (("--bad", args.bad), ("--mutants", args.mutants)):
        if raw and not Path(raw).is_dir():
            print(f"rerunix verify: {label} {raw} is not a folder", file=sys.stderr)
            return USAGE
    report = verify_script.verify(
        checker=Path(args.checker),
        good=Path(args.good),
        bad=Path(args.bad) if args.bad else None,
        mutants=Path(args.mutants) if args.mutants else None,
        rounds=args.rounds,
        timeout=args.timeout,
    )
    if args.json:
        json.dump(report, sys.stdout, indent=2)
        print()
    else:
        s = report["summary"]
        print(f"{report['verdict']}  {args.checker}")
        print(f"  good fixtures passed: {s['good_passed']}/{s['good_total']}")
        print(f"  bad fixtures and mutants killed: {s['killed']}/{s['to_kill']}  ({report['rounds']} rounds each)")
        for reason in report["reasons"]:
            print(f"  - {reason}")
    return OK if report["verdict"] == "accept" else REJECT


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="rerunix", description="Check skills with verdicts that re-run.")
    sub = root.add_subparsers(dest="command", required=True)

    check = sub.add_parser("check", help="run Orchestra's shape gate on skill folders")
    check.add_argument("paths", nargs="+", help="a skill folder, or a folder with skill folders below it")
    check.add_argument("--json", action="store_true", help="print the full report as JSON")
    check.add_argument("--verbose", "-v", action="store_true", help="also list not_set and recommended rules")
    check.add_argument(
        "--tier", choices=shape.TIERS, default=shape.FULL,
        help="which verdict sets the exit code: full Orchestra standard (default) or portable",
    )
    check.add_argument("--tools", help='JSON file {"core": [...], "known": [...]} of real tool names')
    check.set_defaults(run=cmd_check)

    verify = sub.add_parser("verify", help="accept a checker script only if it tells good from bad")
    verify.add_argument("checker", help="the checker script, run as `checker <fixture>`")
    verify.add_argument("--good", required=True, help="folder of fixtures the checker must pass")
    verify.add_argument("--bad", help="folder of fixtures the checker must fail")
    verify.add_argument("--mutants", help="folder of mutated fixtures the checker must fail")
    verify.add_argument("--rounds", type=int, default=3, help="times to run each case (default 3)")
    verify.add_argument("--timeout", type=float, default=30.0, help="seconds per run (default 30)")
    verify.add_argument("--json", action="store_true", help="print the full report as JSON")
    verify.set_defaults(run=cmd_verify)
    return root


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    if getattr(args, "rounds", 1) < 1:
        print("rerunix verify: --rounds must be at least 1", file=sys.stderr)
        return USAGE
    return args.run(args)


if __name__ == "__main__":
    raise SystemExit(main())
