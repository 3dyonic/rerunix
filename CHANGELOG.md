# Changelog

What changes in each release, written for people who use Rerunix.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [semantic versioning](https://semver.org/). While the version starts with 0, a minor version can change how a command or a screen works.

## [Unreleased]

### Added

- `CHANGELOG.md` ships in the package.
- Each GitHub release carries a build provenance attestation for its tarballs (`gh attestation verify rerunix.tgz --repo 3dyonic/rerunix`) and a CycloneDX SBOM.

## [0.2.0]

The first public version.

### Added

- `rerunix`: opens the local app over the repo you are in. `--port`, `--no-open`.
- `rerunix scan`: reads every `SKILL.md` in the repo, including linked folders and the agent folders (`.agents`, `.codex`, `.cursor`, `.gemini`, `.github`, `.opencode`), and names what it skipped. Writes `.rerunix/scan.json`.
- Jobs come first: the jobs page shows jobs that several skills claim as full cards, side by side, and single-skill jobs as one list.
- `rerunix anatomy <skill>`: takes a `SKILL.md` apart, line by line, with each line's kind and what holds it.
- `rerunix sessions`: lists this repo's Claude Code sessions, after asking once before it reads them.
- `rerunix observe [skill]`: shows, line by line, what Claude did after it loaded a skill: followed, skipped, or did not come up, with the command that proves it. `--forget` deletes the kept proof lines.
- Real use and one-line screens read your own sessions, after you agree.
- Script checks on recorded with and without pairs; pairs say plainly that Claude reported them.
- A test page with three steps, opened from the main button.
- `rerunix mcp`: a local MCP server with `list_sources`, `list_skills`, `get_skill`, `get_anatomy`, `get_real_use`, `list_jobs`, `get_job`, `get_results` and `record_pair`.
- The local app refuses requests from other sites.
- "Sample data" mode, labelled everywhere, to walk every flow without a scan.

[Unreleased]: https://github.com/3dyonic/rerunix/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/3dyonic/rerunix/releases/tag/v0.2.0
