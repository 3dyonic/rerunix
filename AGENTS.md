# AGENTS.md

How to work on the Rerunix repository, for people and for coding agents. This repository is public: everything you commit can be read by anyone.

## What this repository is

Rerunix checks the Claude Code skills in a repo, locally. It reads every `SKILL.md`, lists the jobs each skill says it does, takes each skill apart line by line, and shows what Claude really did after loading it. It ships as one npm package: a CLI, a local app and a local MCP server. It sends nothing anywhere.

## Using Rerunix as an agent

This file is for working on the Rerunix code. To use Rerunix from another repo, read [For agents](README.md#for-agents) in the README and the Rerunix skill, [skills/rerunix/SKILL.md](skills/rerunix/SKILL.md). The MCP server also tells a connected agent where to start and what Rerunix never does.

## Layout

| Folder | What it holds | Check |
| --- | --- | --- |
| `cli/` | The `rerunix` command | `npm test`, `npm run pack:check` |
| `src/core/` | Scan, config, anatomy, sessions, observe and the checks | `npm test` |
| `src/mcp/` | The MCP server and its tools | `npm test` |
| `src/api/schema.ts` | The contract shared by the CLI, the app and the MCP server | `npm test` |
| `app/`, `components/`, `lib/` | The local app and its API (`app/api`) | `npm run check:ui`, `npm run screens` |
| `design-system/` | The design system project the screens read their tokens from | `npm run tokens`, `npm run check:ui` |
| `mock/` | A made-up repo for this project's own screen checks. A user cannot turn it on | `npm test` |
| `test/` | Tests and made-up fixtures | `npm test` |
| `scripts/` | Pack check, screen check, UI check, made-up test sessions | CI |
| `bin/` | The package entry point | `npm run pack:check` |
| `skills/rerunix/` | The Rerunix skill and its scripts, shipped in the package | `npm test`, `npm run pack:check` |
| `e2e/` | The end-to-end walks, their Playwright settings, and the container that runs them with no network | `npm run e2e`, `npm run e2e:docker` |
| `.claude-plugin/` | The Claude Code plugin and its marketplace file. The plugin starts the MCP server pinned to the package version | `npm test`, `npm run plugin:check` |

## Rules

1. Work on a branch and open a PR. One change per PR. Work only on the branch you were given; never push to someone else's branch. A fix for what is already released goes into `main`. Work for the next release goes into the release candidate branch: see [Release candidates](#release-candidates).
2. Run the checks in [CONTRIBUTING.md](CONTRIBUTING.md) before you push. A PR merges only when CI and the security checks pass. Never skip, disable or weaken a test or a check to get green.
3. Nothing private goes into the repository: no secrets or tokens, no real session logs or transcripts, no links to private repos, chats, trackers or design files, no internal hostnames, no personal emails. Commit messages and PR text follow the same rule.
4. Rerunix sends nothing off the machine. Do not add telemetry, network calls or remote services.
5. Code copied in from elsewhere needs a licence that allows it; name its source in the PR.
6. User-facing copy (README, CLI output, screens) uses plain words and never names the tech stack.
7. Screens use only the design system's tokens and components. `npm run check:ui` enforces it.
8. A history rewrite, a force-push to `main`, or moving or deleting a release tag needs the maintainer's go-ahead each time, announced before it happens.
9. Check `git diff` before every commit. Do not run bulk scripted edits that can empty or truncate files.
10. Releases are built by `.github/workflows/release.yml` only, never from a laptop.

## Release candidates

Work for the next release collects on a release candidate branch, `RC1`, cut from `main`, so nothing reaches users until it is proven as a whole.

- A PR for the next release goes into `RC1`, or into the PR before it when PRs are stacked. Its checks compare it with its own base, so each PR answers only for its own change.
- A fix lands on `main` first. Then `main` is merged into `RC1`.
- `RC1` never changes the version in `package.json`. Only the PR that takes `RC1` into `main` does, so nothing is published before then. That PR also changes the version in `skills/rerunix/SKILL.md`; a test fails when the two differ.
- A build to try is marked with a git tag on `RC1`: `rc1-1`, `rc1-2`, and so on. Never start one with `v`: those are release tags. `node scripts/rc.mjs rc1-1` builds that tag in a temporary folder, checks the packed tarball and leaves it in the repo folder to install on this machine. It publishes nothing.
- `RC1` goes into `main` in one PR, when it is proven as a whole. That merge is the release.

## Commands

```sh
npm ci
npm run tokens
npm run dev           # the app on http://localhost:6060
npm run lint && npm run typecheck && npm test
npm run check:ui
npm run build && npm run pack:check && npm run offline:check
npm run screens
```
