# Contributing

Pull requests are welcome. Keep one change in each PR: a screen, a command, a check, or the docs.

For a security problem, do not open an issue. Report it privately: [Security → Report a vulnerability](https://github.com/3dyonic/rerunix/security/advisories/new).

## Set up

Node 22 is what CI uses; Node 20.9 or later runs the package.

```sh
npm ci
npm run tokens      # builds the design tokens
npm run dev         # the app on http://localhost:6060
```

## Checks

A PR merges only when CI passes. Run the same checks before you push:

| Command | What it checks |
| --- | --- |
| `npm run lint` | Lint rules |
| `npm run typecheck` | Types |
| `npm test` | Scan, data, API contract and MCP tests, and the check report through the command line, the app's API and the MCP server |
| `npm run check:ui` | Screens use only the design system |
| `npm run build && npm run pack:check` | Installs the packed tarball and runs every command, including `check`, the app's API and every MCP tool |
| `npm run offline:check` | Runs the installed package with the network shut: nothing may even try to go out, no word a person typed may reach any answer or saved file, and two runs in another time zone and language must match byte for byte. Needs macOS, or Linux with user namespaces |
| `npm run screens` | Opens every screen in every mode and fails on errors (needs `npx playwright install chromium` once) |

Every PR also runs the security checks: dependency review, OSV-Scanner, `npm audit`, zizmor and gitleaks.

## How to send a change

1. Fork, then branch from `main`.
2. Make one change. Add or update a test for it.
3. Run the checks above.
4. Open a PR into `main` and fill in the template. A visible change needs a screenshot from a real build.

Changes reach `main` only through a pull request whose checks pass, with no exceptions. `main` can't be deleted or force-pushed. A release can't save its changelog section on `main` by itself, so it warns and the section goes in by a pull request. The rules live in `.github/rulesets/main.json`, and a test keeps every required check one that a pull request reports.

The PR title becomes the line in the changelog, so write it for people who use Rerunix. A title that starts with "Fix" is listed under Fixed. To write the entry yourself, add it under `## [Unreleased]` in `CHANGELOG.md`; on release it is used instead of the titles.

## Rules

- Rerunix runs on the user's machine and sends nothing anywhere. A change must not add telemetry or network calls.
- Never paste real Claude Code session logs into an issue, a test or a fixture: they can hold private content. Use the made-up sessions in `scripts/make-test-sessions.mjs`.
- User-facing copy (README, CLI output, screens) uses plain words and never names the tech stack.
- Code you copy in from elsewhere must have a licence that allows it, and you name the source in the PR.

See also [AGENTS.md](AGENTS.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). By contributing, you agree that your contribution is licensed under the [MIT licence](LICENSE).
