---
name: rerunix-check
description: Run the Rerunix shape gate and checker proof on a skill before you trust it. Use when you add, fork or change a skill.
metadata:
  version: 0.1.0
---

# Rerunix check

## Why

A skill that looks right can still break the standard. A checker script that looks right can still pass bad work. Only a verdict that re-runs counts.

## When

1. You add a skill to a project.
2. You fork or change a skill.
3. You draft a checker script for a step that a person judged by eye.

## Run

1. Run `rerunix check <skill folder>`.
2. Fix each FAIL line, then run the command again.
3. Put good fixtures, bad fixtures and mutants in three folders.
4. Run `rerunix verify <checker> --good <dir> --bad <dir> --mutants <dir>`.
5. Add the checker only when the verdict is accept.

## Before you say done

1. Paste the last `rerunix check` output into the PR.
2. Paste the `rerunix verify` summary for each new checker.
3. Write the Rerunix rules commit that the output names.

## Example

`rerunix check skills/` prints "1 of 1 pass" and the Orchestra commit of the rules.
