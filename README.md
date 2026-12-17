<p align="center">
  <a href="https://rerunix.dev"><img src="https://raw.githubusercontent.com/3dyonic/rerunix/main/.github/rerunix-hero.png" alt="Rerunix: does your skill really do the job? A pixel-art unicorn weighs a skill on a scale." width="100%"></a>
</p>

<h1 align="center">Rerunix</h1>

<p align="center">
  <strong>Does your skill really do the job? What impact does it give?</strong><br>
  Rerunix checks the Claude Code skills in your repo, locally.
</p>

<p align="center">
  <a href="https://rerunix.dev"><strong>rerunix.dev</strong></a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#commands">Commands</a> ·
  <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <a href="https://github.com/3dyonic/rerunix/actions/workflows/ci.yml"><img src="https://github.com/3dyonic/rerunix/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/3dyonic/rerunix/actions/workflows/security.yml"><img src="https://github.com/3dyonic/rerunix/actions/workflows/security.yml/badge.svg?branch=main" alt="Security checks"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/3dyonic/rerunix"><img src="https://api.scorecard.dev/projects/github.com/3dyonic/rerunix/badge" alt="OpenSSF Scorecard"></a>
  <a href="https://github.com/3dyonic/rerunix/blob/main/LICENSE"><img src="https://img.shields.io/github/license/3dyonic/rerunix" alt="MIT license"></a>
</p>

```sh
npx rerunix
```

---

Rerunix reads the Claude skills in your repo, in your home folder and in your installed plugins. It lists the jobs each one says it does, and shows them in a local app and a local MCP server. Jobs come first: when two skills claim the same job, you see them side by side.

It then checks whether a skill does its job. It takes each skill apart line by line, makes tests from the skill's own words, and reads your own Claude Code sessions to see which lines Claude followed, skipped or broke. You can also have Claude run a job with and without a skill, and rate the two results side by side. Scripts do the judging. No model writes a verdict.

## Try it

### In Claude Desktop, with one click

Download `rerunix-<version>.mcpb` from the latest [release](https://github.com/3dyonic/rerunix/releases) and open it. Claude Desktop asks you to install the extension. Then, in any chat, ask Claude "what can Rerunix do?". Rerunix reads the skills you have in Claude: no repo, no folder, no terminal.

### In a repo

Rerunix is on npm. Run it inside the repo whose skills you want to see:

```sh
cd your-repo
npx rerunix
```

The app opens at http://localhost:6060 (or the next free port). Node 20.9 or later.

Every version is published from this repo's release workflow with provenance, and each [release on GitHub](https://github.com/3dyonic/rerunix/releases) carries the same package file.

To build the package yourself:

```sh
git clone https://github.com/3dyonic/rerunix && cd rerunix
npm ci && npm run build && npm pack     # writes rerunix-<version>.tgz
npx --yes --package ./rerunix-*.tgz rerunix
```

To check that a downloaded `rerunix.tgz` was built from this repository by its release workflow (needs the GitHub CLI):

```sh
gh attestation verify rerunix.tgz --repo 3dyonic/rerunix
```

Each release also lists its packages in a CycloneDX SBOM, `rerunix-<version>.cdx.json`.

## Commands

| Command | What it does |
| --- | --- |
| `rerunix` | Opens the app over the repo you are in. `--port 7000`, `--no-open`. |
| `rerunix scan` | Reads every SKILL.md in the repo, in your home folder (`~/.claude/skills`) and in installed plugins, and writes `.rerunix/scan.json`. `--json` prints it. |
| `rerunix anatomy <skill>` | Takes one SKILL.md apart: every instruction line, its kind and what holds it. Writes `.rerunix/anatomy/`. `--lines` lists them, `--json` prints it. `--tests` lists the tests made from the skill's own words: a line that bans a text, demands one, sets a length, names a command or asks for a table gets one, each is proven on made-up samples before it is kept, and the rest are listed with no test. |
| `rerunix observe [skill]` | Shows, line by line, what Claude did after it loaded a skill in this repo: followed, skipped or did not come up, with the command that proves it. With no skill, lists every skill loaded here. `--forget` deletes the kept proof lines. |
| `rerunix doctor` | Puts Claude Code's `/skill-doctor` report next to what Rerunix reads in your sessions: uses and last use per skill, and the cause of each difference. Reads this repo's sessions unless you add `--all-folders`. |
| `rerunix judge <skill> --log <file>` | Scores one finished run of a skill from its session log, with the skill's proven tests only: steps that ran or were skipped, banned text written, whether the output kept the template, and whether each "I ran" and "done" Claude said is backed by the log. Add `--without` for a run meant to be without the skill, or `--live` for a turn of real work. A run only counts when it is fair. The verdict is kept in `.rerunix/runs/`. With no `--log`, it shows the kept verdicts by source, side by side. |
| `rerunix history <skill>` | Reads the skill's judged runs and git. It says whether the skill's files changed since the last run that proved it, and names each file. It says whether Claude Code or the model changed since then, from the newest session in this repo, read only once you allow it. It lists the last 10 runs of each source, side by side. For each file Claude wrote in a fair run with the skill, it says whether the file was committed, as Claude wrote it or with changes, and whether it is still there. Runs judged before this version kept none of this, so they show as not checked. |
| `rerunix hooks install` | Judges real work as it happens, with the same judge. At session start it lists this repo's skills Claude Code will trip on; after Claude edits a SKILL.md it checks that file; when Claude ends a turn it judges each skill Claude loaded on that turn, keeps the verdict as a live turn, and tells Claude once what is still wrong, so Claude can fix it. It never blocks and never says the same thing twice. With `--strict` it also sends Claude back once when it says it ran something, or that it is done, and the log doesn't back it by the end of the turn. Installs into `.claude/settings.local.json`, your personal settings for the repo. `hooks status` shows what is on and, from your session logs, how often each hook ran here, how long Claude Code waited for it and where the last run is written. `hooks uninstall` takes out Rerunix's hooks and nothing else. |
| `rerunix evals export <skill>` | Writes a Claude Code plugin eval suite for the skill in `.rerunix/evals/<skill>/`, to run it with and without the skill. Each case's prompt is a trigger phrase or job its description proves, or one you give with `--prompt`, and `--avoid` adds a task it should stay out of; Rerunix never writes a prompt. Each run starts in an empty folder, so `--files` names the files it starts with, such as the scripts the skill's steps run. Each grader is a proven line test a grader can express exactly, and the rest are listed. It prints the command to run and how many runs it starts. Rerunix never runs it, because it spends tokens, and the command keeps the report on your machine. Plugin eval is experimental, so export and import warn when your Claude Code is newer than the version the format was tested on. `rerunix evals import <skill>` judges each run from its own log and keeps its cost; `rerunix judge <skill>` then puts the runs with the skill next to the runs without it, case by case: checks passed, lines that held more often without it, lines that held anyway, how often it loaded, and how often runs of one case agree. |
| `rerunix sessions` | Lists this repo's Claude Code sessions: skills loaded and by whom, commands, edits. Asks once before it reads the logs. `--json` prints it. |
| `rerunix mcp` | Starts the local MCP server over stdio. `--print-config` prints the line for Claude Code. |
| `rerunix --help` | Lists commands and options. |

To add Rerunix to Claude Code as a plugin, with the MCP server, the Rerunix skill and a slash command for each ask:

```sh
claude plugin marketplace add 3dyonic/rerunix
claude plugin install rerunix@rerunix
```

The plugin starts the MCP server of its own version. It can list the jobs your skills claim, show the skills for a job, check a skill, show which lines Claude followed or skipped in your sessions once you allow it, and say what proving a job would cost. It cannot run a proof, rate for you or read your sessions on its own: you start those. It sends nothing anywhere and never spends tokens on its own. To take it out, run `claude plugin uninstall rerunix@rerunix`.

Or add only the MCP server to Claude Code:

```sh
npm i -D rerunix   # once, so the server starts without a download
claude mcp add rerunix -- npx rerunix mcp
```

In Claude Desktop, install the `.mcpb` extension from the release (see Try it). Started outside a repo, the server reads the skills Claude Desktop keeps for your account, plus `~/.claude/skills` and installed plugins, and keeps its record in `~/.rerunix/`. To read one repo instead, set `"env": { "RERUNIX_ROOT": "/full/path/to/your/repo" }`. The plugin works only in Claude Code.

Its tools: `get_started`, `read_skills`, `get_status`, `list_sources`, `list_skills`, `get_skill`, `get_anatomy`, `get_check`, `get_real_use`, `get_skill_doctor`, `get_hooks`, `get_history`, `list_jobs`, `get_job`, `estimate_job`, `get_results` (which also gives the judged runs by source), `check_draft` and `record_pair`. All of them only read, except `record_pair`, which saves a run for you to rate in `.rerunix/loops/`. `estimate_job` says what proving a job would run and cost, and runs nothing.

## For agents

An agent connected to the MCP server is told what Rerunix is, where to start (`get_status`, then `list_jobs` and `get_job`) and what Rerunix never does. Rerunix also ships a skill, `skills/rerunix/SKILL.md`, that tells Claude when to reach for Rerunix and which tool answers what. To add it to a repo:

```sh
mkdir -p .claude/skills && cp -R node_modules/rerunix/skills/rerunix .claude/skills/
```

The skill names the package and its source, and lets an agent set Rerunix up on its own: install the package, add the MCP server, add the skill and scan. It also explains the CLI for when the MCP server is not connected. Only the Claude Desktop connector needs the person.

The skill brings two scripts that work without the MCP server: `scripts/ready.mjs` says whether Rerunix can answer yet, and `scripts/check-draft.mjs` lists any number in a drafted answer that no Rerunix answer holds. A client that has the MCP server but not the skill can read it at `rerunix://skill`.

What an agent can count on:

- Rerunix sends nothing off the machine.
- It never reads what the person typed.
- It never spends tokens on its own. A proof runs only where the person sends it.
- It reads past sessions only after the person allows it.
- Fixed rules do the judging. No model writes a verdict.

## What it reads and writes

- It reads `SKILL.md` files under your repo, in `~/.claude/skills`, in `~/.claude/plugins`, and in any folder you add on the Sources screen. In Claude Desktop, outside a repo, it reads the skills Desktop keeps for your account instead of a repo, and writes to `~/.rerunix/`. It skips `node_modules`, `.git` and build folders.
- It reads your Claude Code session logs only after you say yes, and only the sessions that ran in this repo. It reads what Claude did and wrote: commands, edits and replies. It never keeps what you typed.
- It writes only `.rerunix/` in your repo: the scan, your settings, each skill's anatomy and tests, the lines that prove a finding, the runs you rate, and the verdicts of the runs Rerunix judged. Add `.rerunix/` to your `.gitignore` if you don't want to commit it.
- It sends nothing anywhere. No telemetry, no network calls.

## Data on screen

| Mode | When | What you see |
| --- | --- | --- |
| Empty | No scan yet | Empty states that ask you to scan. |
| Your scan | After a scan | Your skills and the jobs they claim, each skill's anatomy and tests, what your sessions show, and the runs you rated. |

## Contributing

See [CONTRIBUTING.md](https://github.com/3dyonic/rerunix/blob/main/CONTRIBUTING.md) and the [Code of Conduct](https://github.com/3dyonic/rerunix/blob/main/CODE_OF_CONDUCT.md). What changed in each release: [CHANGELOG.md](https://github.com/3dyonic/rerunix/blob/main/CHANGELOG.md).

## License

The code is under the [MIT licence](https://github.com/3dyonic/rerunix/blob/main/LICENSE). The licence does not cover the Rerunix name or logo: see [TRADEMARKS.md](https://github.com/3dyonic/rerunix/blob/main/TRADEMARKS.md).
