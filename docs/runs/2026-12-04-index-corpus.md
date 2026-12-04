# Shape gate on the skills index, 2026-12-04

What ran: `rerunix check --json` on 9 GitHub repos named in the "Claude Design and Dev Skills" index (data.json sha256 `2cedd9fb8c77…`). Rules: `3dyonic/orchestra@8d2dae534525`.

Re-run: shallow-clone each repo at the commit below, then `rerunix check --json <clone>`.

## Result: 0 of 1,123 skills pass

| Repo | Commit | Skills | Pass | Front matter clean |
|---|---|---|---|---|
| anthropics/skills | c82f95bc9d46 | 20 | 0 | 0 |
| anthropics/knowledge-work-plugins | 93a4bd1e3f6d | 252 | 0 | 1 |
| vercel-labs/agent-skills | 5a37a6329fba | 9 | 0 | 0 |
| obra/superpowers | 22f0b463e7a5 | 15 | 0 | 9 |
| google-labs-code/stitch-skills | 15545974e710 | 16 | 0 | 0 |
| wshobson/agents | e66c24f24d47 | 185 | 0 | 46 |
| Owl-Listener/designer-skills | 42241ae6e1f7 | 111 | 0 | 14 |
| nextlevelbuilder/ui-ux-pro-max-skill | 6bebbb93e759 | 13 | 0 | 0 |
| alirezarezvani/claude-skills | 40b19f35dbeb | 502 | 0 | 47 |

"Front matter clean" = no required front matter rule fails (version match left out, since it needs skill.yaml).

Most common required fails (count of skills):

| Rule | Skills |
|---|---|
| why.present | 1,123 |
| when.present | 1,123 |
| contract.present (no skill.yaml) | 1,123 |
| fm.description.max_words (over 25) | 891 |
| body.max_tokens (over 800) | 729 |
| fm.description.use_when | 388 |
| fm.keys.spec_only | 284 |
| procedure.step.max_words (over 20) | 244 |

## Skills named in the index

| Skill | Verdict | Required fails | Rules |
|---|---|---|---|
| frontend-design | reject | 7 | fm.description.max_words, fm.description.use_when, why.present, when.present, body.max_tokens, procedure.step.max_words, contract.present |
| webapp-testing | reject | 4 | fm.description.use_when, why.present, when.present, contract.present |
| mcp-builder | reject | 5 | fm.description.max_words, why.present, when.present, body.max_tokens, contract.present |
| skill-creator | reject | 10 | fm.description.max_words, why.present, when.present, body.max_tokens, procedure.step.max_words ×4, procedure.skill_link, contract.present |
| web-design-guidelines | reject | 4 | fm.description.max_words, why.present, when.present, contract.present |
| react-best-practices | reject | 7 | fm.name.matches_folder, fm.description.max_words, fm.description.use_when, why.present, when.present, body.max_tokens, contract.present |
| design-md | reject | 5 | fm.description.use_when, why.present, when.present, body.max_tokens, contract.present |
| design-system-patterns | reject | 4 | fm.description.max_words, why.present, when.present, contract.present |
| superpowers brainstorming | reject | 6 | fm.description.max_words, fm.description.use_when, why.present, when.present, body.max_tokens, contract.present |
| superpowers test-driven-development | reject | 4 | why.present, when.present, body.max_tokens, contract.present |
| superpowers writing-plans | reject | 4 | why.present, when.present, body.max_tokens, contract.present |

## What this means

Every third-party skill fails three rules that are Orchestra house style: `## Why`, `## When` and `skill.yaml`. So the full gate cannot tell a sloppy third-party skill from a careful one. Its useful signal on outside skills is the other rules (description length, "Use when", body size, step length). Open question for Yonatan: see the PR description.
