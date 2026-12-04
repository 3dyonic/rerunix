# Shape gate on the skills index, 2026-12-04

What ran: `rerunix check --json` on 9 GitHub repos named in the "Claude Design and Dev Skills" index (data.json sha256 `2cedd9fb8c77…`). Rules: `3dyonic/orchestra@8d2dae534525`.

Re-run: shallow-clone each repo at the commit below, then `rerunix check --json <clone>`. Each report has a full and a portable verdict (RER-27).

## Result: 0 of 1,123 pass full, 73 pass portable

| Repo | Commit | Skills | Full pass | Portable pass |
|---|---|---|---|---|
| anthropics/skills | c82f95bc9d46 | 20 | 0 | 0 |
| anthropics/knowledge-work-plugins | 93a4bd1e3f6d | 252 | 0 | 1 |
| vercel-labs/agent-skills | 5a37a6329fba | 9 | 0 | 0 |
| obra/superpowers | 22f0b463e7a5 | 15 | 0 | 2 |
| google-labs-code/stitch-skills | 15545974e710 | 16 | 0 | 0 |
| wshobson/agents | e66c24f24d47 | 185 | 0 | 33 |
| Owl-Listener/designer-skills | 42241ae6e1f7 | 111 | 0 | 13 |
| nextlevelbuilder/ui-ux-pro-max-skill | 6bebbb93e759 | 13 | 0 | 0 |
| alirezarezvani/claude-skills | 40b19f35dbeb | 502 | 0 | 24 |

**Full** is Orchestra's own verdict. **Portable** leaves out the house-style rules: `## Why`, `## When`, `skill.yaml` and its contract rules, the version match, Orchestra skill links and the extract flag. The list is `HOUSE_STYLE_RULES` in `src/rerunix/shape.py`.

Every skill fails the three house-style rules `why.present`, `when.present` and `contract.present`. The portable fails that rank skills (count of skills):

| Rule | Skills |
|---|---|
| fm.description.max_words (over 25) | 891 |
| body.max_tokens (over 800) | 729 |
| fm.description.use_when | 388 |
| fm.keys.spec_only | 284 |
| procedure.step.max_words (over 20) | 244 |
| fm.name.matches_folder | 62 |
| fm.name.format | 27 |
| fm.no_xml | 23 |

## Skills named in the index (portable tier)

| Skill | Portable | Portable fails |
|---|---|---|
| frontend-design | reject | body.max_tokens, fm.description.max_words, fm.description.use_when, procedure.step.max_words |
| webapp-testing | reject | fm.description.use_when |
| mcp-builder | reject | body.max_tokens, fm.description.max_words |
| skill-creator | reject | body.max_tokens, fm.description.max_words, procedure.step.max_words |
| web-design-guidelines | reject | fm.description.max_words |
| react-best-practices | reject | body.max_tokens, fm.description.max_words, fm.description.use_when, fm.name.matches_folder |
| design-md | reject | body.max_tokens, fm.description.use_when |
| design-system-patterns | reject | fm.description.max_words |
| superpowers brainstorming | reject | body.max_tokens, fm.description.max_words, fm.description.use_when |
| superpowers test-driven-development | reject | body.max_tokens |
| superpowers writing-plans | reject | body.max_tokens |

## What this means

The portable tier now ranks outside skills: 73 pass, and the rest differ in how many quality rules they break. webapp-testing, web-design-guidelines and design-system-patterns are one rule away. The two budgets that reject most skills are Orchestra's: 25 words for a description and about 800 tokens for a body. A curated fork (RER-10) brings a skill up to the full standard.
