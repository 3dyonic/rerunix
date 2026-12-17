---
name: rerunix
description: Answers questions about the Claude Code skills in a repo with the Rerunix tools, from a local scan and the person's own sessions. Use when choosing between skills for a job, checking a skill before relying on it, seeing which lines of a skill Claude follows or skips, or asking what proving a job would cost. A person may say "which skill should I use to write tests?", "does Claude follow my review skill?" or "what would it cost to prove this job?". Not for writing or editing a skill, and not for running a job or a proof.
allowed-tools: mcp__rerunix__get_started, mcp__rerunix__read_skills, mcp__rerunix__get_status, mcp__rerunix__list_sources, mcp__rerunix__list_skills, mcp__rerunix__get_skill, mcp__rerunix__list_jobs, mcp__rerunix__get_job, mcp__rerunix__estimate_job, mcp__rerunix__get_results, mcp__rerunix__get_anatomy, mcp__rerunix__get_check, mcp__rerunix__get_real_use, mcp__rerunix__get_skill_doctor, mcp__rerunix__get_history, mcp__rerunix__get_hooks, mcp__rerunix__check_draft, mcp__plugin_rerunix_rerunix__get_started, mcp__plugin_rerunix_rerunix__read_skills, mcp__plugin_rerunix_rerunix__get_status, mcp__plugin_rerunix_rerunix__list_sources, mcp__plugin_rerunix_rerunix__list_skills, mcp__plugin_rerunix_rerunix__get_skill, mcp__plugin_rerunix_rerunix__list_jobs, mcp__plugin_rerunix_rerunix__get_job, mcp__plugin_rerunix_rerunix__estimate_job, mcp__plugin_rerunix_rerunix__get_results, mcp__plugin_rerunix_rerunix__get_anatomy, mcp__plugin_rerunix_rerunix__get_check, mcp__plugin_rerunix_rerunix__get_real_use, mcp__plugin_rerunix_rerunix__get_skill_doctor, mcp__plugin_rerunix_rerunix__get_history, mcp__plugin_rerunix_rerunix__get_hooks, mcp__plugin_rerunix_rerunix__check_draft, Bash(npm i -D rerunix), Bash(claude mcp add rerunix:*), Bash(mkdir -p .claude/skills), Bash(cp -R node_modules/rerunix/skills/rerunix .claude/skills/), Bash(npx rerunix), Bash(npx rerunix mcp:*), Bash(npx rerunix scan:*), Bash(npx rerunix check:*), Bash(npx rerunix anatomy:*), Bash(npx rerunix observe:*), Bash(npx rerunix history:*), Bash(npx rerunix judge:*), Bash(npx rerunix hooks status:*), Bash(npx rerunix doctor:*), Bash(node scripts/ready.mjs:*), Bash(node scripts/check-draft.mjs:*)
metadata:
  author: Rerunix
  source: https://github.com/3dyonic/rerunix
  package: rerunix
  version: 0.13.0
---

# Rerunix

Rerunix reads the person's skills: in chat, the skills Claude keeps for their account; in a project, every SKILL.md in it; and always `~/.claude/skills` and installed plugins. It lists the jobs each skill says it does, takes each skill apart line by line, and reads the person's past Claude Code sessions to show which lines Claude followed, skipped or broke. Fixed rules do the judging. No model writes a verdict.

## Setup

This skill comes with the `rerunix` package on npm, and its source is https://github.com/3dyonic/rerunix. It needs Node 20.9 or later. You can set it up on your own, in the repo:

1. Install the package: `npm i -D rerunix`.
2. Add the MCP server to Claude Code: `claude mcp add rerunix -- npx rerunix mcp`.
   Its tools appear in the next session.
3. Add this skill to the repo: `mkdir -p .claude/skills`, then `cp -R node_modules/rerunix/skills/rerunix .claude/skills/`.
4. Read the skills: `npx rerunix scan`.

You may open the app over the repo yourself, to show the person: run `npx rerunix`. It opens at http://localhost:6060.

Claude Desktop is the one place you can't set up. Tell the person to add a connector in Claude Desktop's settings with the command `npx rerunix mcp`.

Until the MCP server is connected, use the CLI below. It answers the same questions.

## Why

A skill says what it does, but its words are not proof. Rerunix shows what the skill claims, which other skills claim the same job, and what Claude really did with it.

How it helps you:

- It shows which skill does a job best, so you pick the right one.
- It shows which lines of a skill Claude skips, so you know what to watch.
- It checks a skill before you rely on it.

## When to use it

- The person asks which skill to use for a job, or which of two skills is better.
- You are about to rely on a skill and want to know whether it holds up.
- The person asks whether Claude follows a skill, or which lines it skips.
- The person asks what proving a job would cost before anything runs.

## Inputs

- A job or a skill. If the person names neither, call `list_jobs` and ask which job they mean.
- A scan of the repo. If nothing is scanned yet, call `read_skills`. It reads the skills and writes only `.rerunix/scan.json`.
- Permission to read past sessions, for `get_real_use` only. If it is missing, answer from the other tools and point the person to the Allow button on the Rerunix card.
- A record of past work, for `get_real_use` only. Only Claude Code and Cowork keep one. In a plain chat it answers `not-here`: say that what Claude did is seen only in Claude Code and Cowork, and answer from the other tools.

## Journeys

`get_started` shows the person a card with a button for each journey. Each button sends the journey's first question as their message. Follow the journey they pick, with its tools in this order:

| Journey | Tools, in order | The person's own step |
| --- | --- | --- |
| Pick a skill for a job | `list_jobs`, `get_job`, `check_draft` | None |
| Check a skill before relying on it | `list_skills`, `get_check`, `get_anatomy` | None |
| See what Claude really did with a skill | `list_skills`, `get_real_use` | Allow reading past sessions, with the card's Allow button |
| Prove which skill does a job better | `list_jobs`, `estimate_job`, `get_results` | Say yes to the estimate, then rate each pair on the card |
| Keep watch after every session | `get_hooks` | Say yes before you install the hooks |

## Which tool answers what

| Question | Tool |
| --- | --- |
| What is Rerunix, and what can I ask? | `get_started` |
| Read the skills here, or read them again | `read_skills` |
| Can Rerunix answer here yet? | `get_status` |
| What jobs do the skills here say they do? | `list_jobs` |
| Which skills claim this job, and which one has the most proof? | `get_job` |
| What does this skill promise, line by line? | `get_skill`, then `get_anatomy` |
| Is this skill written so Claude Code can use it? | `get_check` |
| Does Claude follow this skill in real work? | `get_real_use` |
| What would proving this job run and cost? | `estimate_job` |
| What did past test runs show? | `get_results` |
| Did the skill change since it was last proved? | `get_history` |
| Where do the skills come from? | `list_sources`, `list_skills` |
| What do Rerunix's hooks do here? | `get_hooks` |
| How does Claude Code's own skill report compare? | `get_skill_doctor` |
| Does my draft use only numbers Rerunix gave? | `check_draft` |

Without the connector, `node scripts/ready.mjs` in the repo says the same as `get_status`, and `node scripts/check-draft.mjs <draft> <answer.json>` does what `check_draft` does.

## The CLI

The CLI answers the same questions as the tools, in a terminal. Run it in the repo. Add `--json` where a command has it, and read the JSON instead of the text.

| Command | What it gives |
| --- | --- |
| `npx rerunix scan --json` | Every skill and the jobs each one says it does. Writes `.rerunix/scan.json`. |
| `npx rerunix check <skill> --json` | What `get_check` gives: the skill's parts, inputs, output template, rules, done check and allowed tools. With no skill, every skill. |
| `npx rerunix anatomy <skill> --json` | What `get_anatomy` gives. `--tests` adds the tests made from the skill's own words. |
| `npx rerunix observe <skill> --json` | What `get_real_use` gives: per line, followed, skipped or did not come up. |
| `npx rerunix history <skill> --json` | What `get_history` gives. |
| `npx rerunix judge <skill> --json` | The kept verdicts for the skill, by source, side by side. |
| `npx rerunix hooks status --json` | What `get_hooks` gives. |
| `npx rerunix doctor --json` | What `get_skill_doctor` gives. |

You run every command yourself, and never send the person to a terminal. Some need the person's yes first:

- Never run a command with the yes flag. It allows reading past sessions, and only the person can allow that, with the Allow button on the Rerunix card.
- Hooks install changes the person's Claude Code settings. Ask, wait for a yes, then run it.
- Evals export, the command it prints, and load tests start runs that spend tokens. Show the estimate with `estimate_job`, wait for a yes, then run them.

## Steps

1. Call `get_started`, the first time in a conversation or when the person asks what Rerunix does.
2. If the MCP server is off, run `node scripts/ready.mjs` in the repo.
3. If nothing is scanned yet, call `read_skills`. Take every other step under next yourself, except the person's own.
4. Follow the journey the person picks. For a question about a job, call `list_jobs`, then `get_job` for the closest job.
5. For a skill you are about to rely on, call `get_check` and `get_real_use`.
6. If `get_job` says there is not enough proof, say so and offer `estimate_job`.
7. Write the answer in the shape under Output.
8. Pass the draft and the answers it came from to `check_draft`, and fix every number it lists.

## Rules

- Never write a rating, a verdict or a winner of your own. Where the answer says "not enough proof" or "not checked", say that.
- Never start a proof or a run on your own. `estimate_job` runs nothing. After the person says yes to the estimate: in Claude Code, run the commands it gives; in chat, do the job yourself, once following the skill and once without it on the same input, and save each pair with `record_pair`. The person rates each pair on the card. Never rate one yourself.
- When `get_real_use` says reading sessions is not allowed, point the person to the Allow button on the Rerunix card. Do not allow it for them or read the sessions another way.
- When `get_status` says sample data is on, say the results are sample data and not the person's own.
- When a Rerunix card shows an answer, the person already sees it. Do not repeat the card's rows as text or a table; say only what the card does not show.
- Run every step yourself and never send the person to a terminal.

## What Rerunix never does

- It sends nothing off the machine.
- It never reads what the person typed. It reads what Claude did and wrote.
- It never spends tokens on its own.
- It reads past sessions only after the person allows it.
- It writes only to the `.rerunix/` folder in the repo.

## Output

```
<Job or skill>
Found: <what the tool found, with each count, its sample size and the SKILL.md line it comes from>
Not checked: <what is not checked yet, and why, in the tool's words>
Next: <the step the person can take, if any>
```

## Example

The person asks "which skill should I use to fix error messages?". `get_job` for `fix-error-messages` lists two skills and says there is not enough proof to choose yet.

```
Fix error messages
Found: 2 skills claim it: ux-writing (line 4) and copy-review (line 7). Neither has a run with and without it.
Not checked: which one does the job better. Not enough proof to choose yet.
Next: estimate_job can show what a proof would cost. Nothing runs until you start it.
```

## Done when

- `check_draft` lists no unknown numbers for the answer.
- The answer has the four lines under Output.
