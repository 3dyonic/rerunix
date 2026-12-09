# Rerunix

**Does your skill really do the job it needs to? What impact does it give?**

Rerunix reads the Claude skills in your repo, lists the jobs each one says it does, and shows them in a local app and a local MCP server. Jobs come first: when two skills claim the same job, you see them side by side.

This is Phase 1: the package, the app shell and every screen. The scan is real. Runs, scores and ratings arrive in Phase 2; until then those screens show sample data, and every sample screen says so.

## Try it

Rerunix is not on npm yet. Get the package file `rerunix-0.1.0.tgz` (from a release, or build it below), then run it inside the repo whose skills you want to see:

```sh
cd your-repo
npx --yes --package /path/to/rerunix-0.1.0.tgz rerunix
```

To build the package yourself:

```sh
git clone https://github.com/3dyonic/rerunix && cd rerunix
npm ci && npm run build && npm pack     # writes rerunix-0.1.0.tgz
```

The app opens at http://localhost:6060 (or the next free port). Node 20.9 or later.

## Commands

| Command | What it does |
| --- | --- |
| `rerunix` | Opens the app over the repo you are in. `--port 7000`, `--no-open`. |
| `rerunix scan` | Reads every SKILL.md and writes `.rerunix/scan.json`. `--json` prints it. |
| `rerunix mcp` | Starts the local MCP server over stdio. `--print-config` prints the line for Claude Code. |
| `rerunix --help` | Lists commands and options. |

To add the MCP server to Claude Code:

```sh
npm i -D /path/to/rerunix-0.1.0.tgz   # once, so `npx rerunix` finds it
claude mcp add rerunix -- npx rerunix mcp
```

Its tools: `list_sources`, `list_skills`, `get_skill`, `list_jobs`, `get_job`, `get_results`. All of them only read.

## What it reads and writes

- It reads `SKILL.md` files under your repo (and any folders you add on the Sources screen). It skips `node_modules`, `.git` and build folders.
- It writes only `.rerunix/` in your repo: `scan.json` and `config.json`. Add `.rerunix/` to your `.gitignore` if you don't want to commit it.
- It sends nothing anywhere. No telemetry, no network calls. Next.js telemetry is turned off.

## Data on screen

| Mode | When | What you see |
| --- | --- | --- |
| Empty | No scan yet | Empty states that ask you to scan. |
| Your scan | After a scan | Your skills and the jobs they claim. Run and score screens say "arrives in Phase 2". |
| Sample data | "Show sample data" switch in the top bar | A full example repo, so you can walk every flow: run, rate, score, test added, anatomy. Labelled "Sample data" everywhere. |

## Working on Rerunix

```sh
npm ci
npm run tokens      # builds design tokens with open-ds
npm run dev         # app on http://localhost:6060
npm test            # scan, data and API contract tests
npm run check:ui    # open-ds check: screens use only the design system
npm run build && npm run pack:check   # installs the tarball and checks every command
npm run screens     # screenshots every screen in every mode, fails on errors
```

- `app/` screens and the local API (`app/api`), Next.js App Router
- `cli/` the `rerunix` command, `src/core` scan and config, `src/mcp` MCP tools, `src/api/schema.ts` the shared contract
- `design-system/` an Open DS 0.4.2 project with its own scheme, `rerunix` (content-first plus an overlay). `npm run design-system` rebuilds it from scratch.
- `mock/` the labelled sample data

## License

MIT
