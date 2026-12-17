# Changelog

What changes in each release, written for people who use Rerunix.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [semantic versioning](https://semver.org/). While the version starts with 0, a minor version can change how a command or a screen works.

## [Unreleased]

## [0.13.0]

### Changed

- Rerunix installs in about 25 MB with no other packages, down from 477 MB. Every command and the MCP server now run from one bundled file, and the app ships as a ready-built folder with only the files it uses. This applies to the plugin, `npx rerunix mcp`, a Claude Desktop connector and `npx rerunix`.
- The plugin starts its MCP server straight from its own folder, so starting it downloads nothing and it is always the plugin's own version.

## [0.12.0]

### Added

- Slash commands for the plugin: `/rerunix:status`, `/rerunix:jobs`, `/rerunix:check` and `/rerunix:prove`. Each one asks Claude to use only the Rerunix tools it names, and none runs anything on its own.
- The first answer in a chat is now a card. The status card shows whether the repo is scanned, how many skills and jobs were found, whether past sessions may be read, and the next step if something is missing.
- `list_jobs` takes words, such as "error messages", to find one job.

### Fixed

- On a big scan, the list of jobs was too long for Claude to read or show as a card. It now carries the most-claimed jobs first, with counts and a short list of the skills that name no job, and says how many it left out. The full lists stay in the app.

## [0.11.0]

### Changed

- When Claude shows a Rerunix answer as a card, it no longer writes the same answer out again under the card. Claude gets a short note that the card is already on screen, and adds only what the card does not show. Where no card is drawn, as in a terminal, the answer keeps its plain words.
- The card's header shows the unicorn logo, as in the card's design, in place of the letter R.

### Fixed

- The connector icon now also comes as PNG, so hosts that do not show SVG icons show the unicorn instead of a letter.

## [0.10.0]

### Added

- Screenshots for plugin directory listings, in `assets/listing/`: the jobs card and the rate-a-pair card in chat, and the job page with its ranking. `npm run listing` takes them again from the real card and app on the sample data, and each says so. They are not in the published package.
- The job page shows how you rated its pairs on the chat card: how many are rated, and per skill how often the run with the skill was better, the run without it, or about the same. It says it the same way the card does, and it shows only once you have rated a pair.
- The Rerunix connector now carries the unicorn logo as its icon, so a host can show it next to the connector. There is a light version, and a dark version on a light tile so the outline stays visible. The icon travels inside the connector's answer, so nothing is fetched from the network.

## [0.9.0]

### Added

- Rate a pair in chat: after Claude records a run with and without a skill, a card shows the two outputs as Side A and Side B, without saying which had the skill. One tap says which did the job better, or about the same. The card then shows the next pair, and once every pair is rated it shows the count per skill. The job card has a button to rate the pairs. Only you can rate: Claude cannot press the button, and the rating is saved in this repo.
- The package ships a Rerunix skill, `skills/rerunix/SKILL.md`, that tells Claude when to reach for Rerunix and which tool answers what. It brings two scripts: `ready.mjs` says whether Rerunix can answer in the repo yet, and `check-draft.mjs` lists any number in a drafted answer that no Rerunix answer holds.
- The MCP server tells a connected agent what Rerunix is, where to start and what it never does, and serves the skill at `rerunix://skill`.
- The README says how to add the plugin in Claude Code, what it can and cannot do, and how to take it out.
- One name and one line say what Rerunix is, the same in the package, the plugin, the marketplace, the MCP server's own info, the app and the README. A test fails when one of them drifts.
- End-to-end walks in a real browser: `npm run e2e` plays them on this machine and `npm run e2e:docker` in a container. They run on the installed package with the made-up test sessions and the network shut: scan, the jobs list, a job, proving a job, a skill, its anatomy and a line, Real use before and after it is allowed, and a line flagged from a card in chat. CI runs the container on each pull request.
- `npm run plugin:check` checks the plugin from the packed package: Claude Code installs it in a clean profile, the server it starts answers each ask with the network shut, a newer version replaces it, and uninstalling leaves nothing of Rerunix. CI runs it.
- A marketplace file, so Claude Code can install the plugin from the published package of the same version. The pack check now limits the package to 12 MB, refuses tests, fixtures, mock data, design files and keys in it, and installs the packed plugin in a clean Claude Code profile to compare what lands.
- The repo is a Claude Code plugin: it brings the MCP server, pinned to the same package version, and the Rerunix skill. Three new MCP prompts give the plugin a slash command for each ask: `check_skill`, `proof_cost` and `open_app`, next to `shared_jobs`, `skills_for_job` and `skill_sources`.
- Two MCP tools: `get_status` says whether Rerunix can answer yet and what to do first, and `check_draft` checks a drafted answer's numbers against the Rerunix answers it came from.

## [0.8.0]

### Changed

- A job's score now says how many rated pairs your rating rests on, and counts your answers to "Did this get the job done?" on their own, per side, beside the promise rating.
- Correcting a rating on a pair you already finished now changes the score. Before, the score kept the old rating.
- When a skill's lines change between two pairs, your rating is now measured against the lines each pair had, so it can no longer go above 100%.

## [0.7.0]

### Added

- `rerunix history <skill>` reads a skill's judged runs and git. It says whether the skill's files changed since the last run that proved it, and which ones. It says whether Claude Code or the model changed since then, read from the newest session in this repo once you allow reading sessions. It lists the last 10 runs of each source, side by side. And it follows each file Claude wrote with the skill in git: committed or not, as Claude wrote it or with changes, changed later, or deleted. The same is in the app's API at `/api/skills/<id>/history` and in the MCP server as `get_history`.
- Each judged run now keeps when it ran, the Claude Code version and model its log names, a hash of each file in the skill's folder, and which files Claude wrote. For a whole write it also keeps the id git would give that text, never the text itself.

- `rerunix evals export` and `evals import` say which Claude Code version the plugin eval format was tested on (2.1.272). Import warns when a run came from a newer Claude Code or another result format, read from the result file itself. Export warns when the newest session in this repo ran a newer version, and only reads that when you allowed reading sessions; otherwise it tells you how to check. Rerunix still never runs the eval or `claude` itself.

### Changed

- When you load a skill by typing `/name` followed by words, Rerunix no longer keeps those words. It keeps only which skill you loaded, as it already did for everything else you type.
- `rerunix check` reads session logs only once you allow it for this repo, and then only this repo's. Before, it read every repo's logs to say whether a tool was used and what a load cost. Without permission it now says those were not checked and how to allow it.
- `rerunix check` no longer reports guesses when a skill's front matter does not parse. The name, description, triggers, tools, source and maker show as not checked, instead of missing.
- Each tool `rerunix check` lists now names the SKILL.md line it is written on.
- The promise count gives a reason for every promise that has no test: no check kind fits, it only says when to load the skill, it sits under a heading Rerunix does not know, or its test's proof failed.
- The app's skill page data and the MCP server's `get_check` now check a skill whose front matter does not parse, as `rerunix check` already did. They say what was not read, instead of giving no check or saying the SKILL.md could not be read.
- `rerunix observe` shows how many sessions each count comes from, for example "loaded in 3 of 8 sessions".
- Wording that read as certain now says what it rests on: a script's read finds no sign of network use, rather than saying it has none, and an allowed tool is unused by the skill's text, rather than never used.

## [0.6.0]

### Added

- `rerunix hooks status` now shows what Rerunix's hooks did in this repo, read from your session logs: how often each hook ran and in how many sessions, how long Claude Code waited for it (a typical run, the longest and the total), how many runs failed, blocked or timed out, and the log file and line of the last run. Other hooks are not counted. It reads the logs only once you allow it, and `--json` prints the result.
- The same report is in the app's API at `/api/hooks` and in the MCP server as `get_hooks`: which of Rerunix's hooks are on, and, once you allow reading sessions, what they did.

### Changed

- The MCP server now marks a refusal or an error, such as an unknown skill id, as an error, so the client can tell it from a result. The message still says what to do next.

## [0.5.0]

### Added

- `rerunix judge` scores one finished run of a skill from its session log, by fixed rules and with the skill's proven tests only. It reports the steps that ran or were skipped, banned text Claude wrote, whether the output kept the skill's template and left no blank, and whether each command Claude said it ran, and each "done", is backed by the log. A run counts only when it is fair: the skill loaded in a run with it, and never loaded or was read as a file in a run without it. Verdicts are kept in `.rerunix/runs/` and shown by source (staged with the skill, staged without it, live turns), side by side and never added together, in the command, the app's Benchmark tab, `get_results` and `/api/results`. Observe and the after-load reader now use the same checks, and their results are unchanged.
- `rerunix hooks install` judges real work as it happens. At session start it lists the repo's skills Claude Code will trip on, after Claude edits a SKILL.md it checks that file, and when Claude ends a turn it judges each skill Claude loaded on that turn and tells Claude what failed. The verdicts are kept as live turns, next to staged runs. The stop hook tells Claude once what is still wrong at the end of the turn, never repeats itself, and says nothing while Claude is already going on because of a stop hook. `--strict` also sends Claude back once when it says it ran something, or that it is done, and the log doesn't back it by the end of the turn. A hook never fails your session: any error ends it quietly. They go into your personal settings for the repo, `hooks status` shows them, and `hooks uninstall` takes out only Rerunix's hooks.
- `rerunix evals export <skill>` writes a plugin eval suite from the skill's proven tests, to run with and without the skill. Prompts come only from trigger phrases and jobs the description proves, or from `--prompt`. Rerunix prints the command and never runs it. `rerunix judge` and the app's Benchmark tab now put staged runs with the skill next to runs without it: checks passed on each side, lines that held more often without the skill, lines that held anyway, how often the skill loaded, and how often runs of one case agree. What can't be compared yet is named, not guessed.
- Claims are read more carefully. A sentence that says a command did not run ("I skipped `x`, so I can't say it passes") is no longer read as a claim that it ran. A claim or a "done" that the log backs later in the same run is marked as fixed later. In a reply, a template's headings, columns and fields count only on heading, table and field lines, so a reply that only talks about the work is not taken for the output.
- `rerunix evals export` takes `--files <path>` for the files each run starts with, such as the scripts a skill's steps run (each plugin eval run otherwise starts in an empty folder), and `--avoid "<task>"` for a task the skill should stay out of. The files go in place through a scaffold script that holds them, and the printed command adds `--scaffold`.
- `rerunix evals import <skill>` judges each run plugin eval made from that run's own log, with the same judge, and keeps what each run cost in money and tokens. Runs are compared with and without the skill only within the same case, so one prompt is never set against another. Where plugin eval counted a refused Skill call as the skill firing, import says the skill never loaded. The exported suite now lists the tools each case needs, the printed command grants only those, and the export warns when a step names a file outside the skill's folder, because each eval run starts in an empty folder.
- Run compare, on a line's page, Real use and the Benchmark tab, runs a task with the skill and without it on your own Claude Code and judges both runs from their logs. You choose the task and 1 to 3 runs on each side, see what the runs will cost, and nothing starts until you confirm. A line no proven test holds gets no button, since no run could show it.

### Fixed

- When a skill says where to save its result, a reply is no longer taken for the output, so a reply that only sketches a brief doesn't count as one. A file written somewhere else still counts, and "where it writes" reports the wrong place.
- `rerunix evals import` now gives plugin eval's own reason when it refused a run, instead of saying the run's log was gone. On a Mac with Docker Desktop, plugin eval refuses to grant Bash.
- With runs to compare with and without the skill, `rerunix judge` and the Benchmark tab now say so when no line held more often without the skill, or in every run without it, instead of leaving those lines out. The Benchmark tab also shows the checks passed with and without the skill.

## [0.4.0]

### Added

- `rerunix doctor` puts Claude Code's `/skill-doctor` report next to what Rerunix reads in your session logs, skill by skill. Uses and last use are compared; where they differ, the cause is named (the use is older than your oldest session log, or Rerunix read only this repo) or the row says it is not explained. Skill doctor's listing cost, paid every turn, is shown next to Rerunix's estimate of a full load, paid when the skill runs, and never compared with it. It reads only the report Claude Code wrote to the log, and this repo's sessions unless you add `--all-folders`. The same comparison is in the MCP server (`get_skill_doctor`) and the app's API (`/api/doctor`), and `get_real_use` now carries what happened around each load.
- `rerunix observe <skill>` now says what happened around the skill in your sessions, with every count out of its total:
  - how often it was loaded, in which sessions, by Claude or by you, by the main conversation or a helper agent, and on which request;
  - how many sessions offered it to Claude and never loaded it, and which other skills were loaded with it;
  - whether the whole skill came, and whether it was cut short when Claude Code put it back after a compaction;
  - which of its files Claude opened, whether its steps ran in its order, and the tools used outside its allowed list (a count, never a break);
  - files written three times or more, and commands that failed and whether they were run again;
  - whether the output kept its template and filled its blanks, and whether Claude wrote it where the skill says;
  - when Claude said it ran one of the skill's checks, or said it was done, whether the log shows the check ran and passed first.

  What no fixed rule can see is listed as not checked, with the reason: where the skill says to stop, the tokens and time a skill costs inside a session, and its "always" rules. The same answers come from the app's API and the `get_real_use` tool.

### Changed

- A sentence with "without" no longer gives a never-written test: "without `await`" names what is missing, not a text to ban. A sentence no longer ends after "e.g.". Saved test packs are made again on the next scan.
- A failed command counts as run again only when a later command starts with the same program and the same first word that is not a flag. Before, two different `ls` commands in a chain counted as one command run twice.
- A Skill call that failed no longer counts as a load. `observe` says when Claude asked for a skill and the load failed, and when it read the skill's SKILL.md as a plain file instead; neither is judged, since the skill's allowed tools did not apply.
- A step whose command has a blank in it (`check.py briefs/[name].md`) matches the command Claude ran with a real name in its place, and only a word of that shape. "Done:" at the start of a reply counts as saying done.
- A step that names a tool by its short name (`get_component`) is followed when Claude calls its full name (`mcp__server__get_component`). A step that names another way to do it that Rerunix can't read ("`check_layout` or `kit check`") has its test dropped, with the reason, instead of being marked skipped.

## [0.3.0]

### Added

- `rerunix check` takes each skill further apart. It shows:
  - which front matter fields Claude Code reads, and which it never reads;
  - the skill's parts (when, inputs, steps, rules, output, examples, done check) and where each one starts;
  - its inputs, and what it does when one is missing;
  - its output templates;
  - every never, always and must rule;
  - each done criterion, and whether a fixed rule could check it;
  - the files it bundles, which lines point to each, and the ones nothing points to;
  - whether its allowed tools fit the commands it runs.
- Tests written from a skill's description. Each trigger phrase it quotes, and each job it names, becomes a test: when a person sends those words, does Claude load the skill? The words are the description's own, so no model writes them. Each test is proven on made-up sessions before it is kept. A one-word keyword, a slash command, a phrase that names the skill or a phrase cut short is dropped, with the reason. `rerunix check` and `rerunix anatomy <skill> --tests` list them. They run only when you start them.
- A `get_check` tool in the MCP server, and the same report on a skill's page data, for a scanned repo.

### Changed

- Examples written among a skill's instructions ("Example:", "Good:", "Bad:") are kept apart from them and counted as neither instructions nor rules. A line marked ❌ is read as a rule against it, and one marked ✅ as a rule for it.
- Fewer wrong tests from a skill's lines. An "always written" test no longer asks for a fallback ("a decision or [awaiting decision]"), one of two choices, or a blank to fill ("[n] of [N]"). A length limit that holds for one part ("labels (at most 3 words)", "Evidence: … at most 240 characters") or that is a floor gives no test. A template cell that says what to write ("[finding, source, date]") is no longer read as a list of values to pick. The template itself gets only its own table tests. Saved test packs are made again on the next scan.
- `rerunix check` says which checks a skill brings in its own folder: check scripts it tells Claude to run, check scripts it never names, eval cases, tests of its own scripts, and output shapes. A file under an examples or templates folder is left out, and "eval" inside another word ("retrieval") no longer counts. Rerunix lists them and does not run them.
- If a script of yours reads `rerunix check --json`, the `get_check` tool or the app's `/api/skills/<id>`: a skill's own checks (`innerChecks`) now have the kinds "check script", "eval cases", "script test" and "output shape", in place of "evals file", "fixtures" and "json schema". Each one also says, in `named`, whether SKILL.md names the file. In the text output, the "Ships:" line is now "Brings its own checks:".
- Only a proven test judges a line in your sessions. Before, a step whose test was dropped, such as a chain of commands the reader can't match, was still marked followed or skipped. Now it waits on your rating list, like any line no proven test holds. A saved test pack that was changed by hand judges nothing; one made by an older Rerunix is made again. The pack's check now covers each line's words too, so saved packs are made again on the next scan.
- `rerunix load-tests <skill>` prints one command per trigger phrase or job from the skill's description, for you to run. Each one starts Claude in plan mode, so it changes no file. `rerunix load-tests --grade` then reads your session logs and says whether Claude loaded the skill, another skill, or none. Rerunix runs nothing and spends no tokens itself, and it finds each run by the session id its command sets, never by what was typed.
- Stay-out tests from the description. Each case it rules out ("Not for X", "Does not cover X", "For X, use Y") becomes a test: when a person sends those words, does Claude leave the skill alone? Where the description names the skill to use instead, the test says so. `rerunix load-tests` prints them with the load tests, and `--grade` reports whether Claude left the skill alone.
- `rerunix check` and `rerunix anatomy <skill> --tests` now say how many of a skill's promises have a proven test, always with the total: each line in SKILL.md and each phrase, job or ruled-out case in the description. The rest are counted as not checked, with how many of them sit under headings Rerunix does not know.

## [0.2.4]

### Added

- A "sentence form" kind of test, for a line that asks every item to open with a verb ("Every commit message starts with a verb", "Start each bullet with an action verb"). It flags only the clear breaks: an item that opens in the past tense, with an -ing form, with a word such as The or Your, or with a verb that ends in s. It is a proxy and reads English only. A line about one kind of thing, such as buttons, gets no test.

### Changed

- The README says what Rerunix does today, and what it reads and writes. The lines about sample data and about a later phase are gone.

### Removed

- The "Show sample data" switch and the "See it with sample data" button. The app shows your own scan only, and `--data` takes `empty` or `real`. The made-up repo stays inside the project for its own screen checks and cannot be turned on in the installed app.

## [0.2.3]

### Fixed

- The picture and the links in the README now show on the npm and GitHub Packages pages. They pointed at files beside the README, which only exist on the repo page.

## [0.2.2]

### Added

- Observe reads what Claude wrote back to you, so a skill whose output is the reply itself gets checked. A banned text in a reply breaks the line, with the reply line as proof. A session counts for such a line when Claude edited a file or wrote a reply of 200 characters or more. What you typed is still never kept. The question `rerunix sessions` asks says so.
- The scan reads the skills that load in every repo: the ones in your home folder (`~/.claude/skills`) and the ones of installed plugins (`~/.claude/plugins`). Each is its own source. A plugin skill kept several times with the same text counts once. So a skill a session loaded from a plugin can be observed like a repo skill. Set `RERUNIX_CLAUDE_HOME=off` to scan the repo only.
- The anatomy reads many more skills. A heading that is not on the list is sorted by a word it holds ("Form layout rules" is a Rule heading, "Worked examples" is not judged). Under any other heading, such as "Layout" or "Labels", each list item is read as a rule. A plain paragraph there stays unsorted. On the 20 skills of anthropics/skills this reads 1,041 instruction lines, up from 102.
- Three kinds of test that read tables: "table shape" (the output has the tables and columns of the skill's own template), "cell value" (a cell holds only the values the template lists for its column, such as yes or no) and "column filled" (a line that asks every row for a column the template names). They run on a recorded pair when one of the two outputs holds a table. Tables are read by a Markdown parser, and its exact version is part of the test pack hash.

### Fixed

- The rule that reads a banned text from a line is stricter, so fewer lines get a wrong "never written" test. The words between the "never" word and the text must be about writing ("never use", "never a literal", "No button reads"). "Never ship while `recalc.py` reports errors" names a file and bans no text. A list of banned texts ends at the first text that is not joined by a comma, "or" or "and". One plain character, such as a dot, is never a banned text.
- A session in which Claude gave no reply, such as one that stopped at a failed sign-in, is no longer listed, counted as a load or judged. `rerunix sessions` says how many were left out.
- The note for same-named skills gives their real number instead of always saying two.

## [0.2.1]

### Added

- `CHANGELOG.md` ships in the package.
- `rerunix anatomy <skill> --tests` lists the tests Rerunix makes from the skill's own words. A line that bans a text gets a "never written" test, and a line that names a script, command or tool gets a "step happened" test. Each test is proven on made-up samples before it is kept; one that fails its proof is dropped and listed with the reason. Lines that fit no kind are listed with no test. The tests are saved as a pack with a hash in `.rerunix/tests/`.
- Three more kinds of test: "always written" (the output must hold a text the line names), "text pattern" (a ban on texts "like" an example catches every text of the same shape, so a ban on `bg-blue-500` also catches `text-red-600`) and "length limit" ("under 60 characters", "25 words or fewer"). Each test says in plain words what it checks. One that catches a clear break but cannot show the line was fully kept is marked a proxy.
- Script checks on a recorded pair now run every kind that reads what Claude wrote, and the rating view shows what each one checks.
- A recorded pair keeps the hash of the test pack its script checks came from, and the rating view shows it.
- Each GitHub release carries a build provenance attestation for its tarballs (`gh attestation verify rerunix.tgz --repo 3dyonic/rerunix`) and a CycloneDX SBOM.

### Changed

- A script check that no side has broken in any recorded pair is left out of the score and listed on the score page, because it tells the sides apart in none. It counts again as soon as one side breaks it.
- Two lines of a skill that ban the same texts now share one script check on a recorded pair, so the same ban is not counted twice.
- A "never" word inside a quoted text no longer makes the line a ban.
- A "never" word bans a text only when the text sits in the same clause, and a quoted word used as the sentence's own verb is not a ban.

### Fixed

- `rerunix sessions` and `rerunix observe` no longer count a built-in command you typed, such as `/model` or `/compact`, as a loaded skill. A typed command counts when the session listed a skill of that name.
- When two scanned skills share a name, Observe now reads which copy was loaded from the folder the session log names, and treats two copies with the same text as one. Before, it counted nothing for either copy.
- `rerunix sessions` and `rerunix observe` now find a repo's Claude Code sessions when the folder path is spelled with different capital letters or reached through a link. On a Mac these are the same folder, and before they were read as two.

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

[Unreleased]: https://github.com/3dyonic/rerunix/compare/v0.13.0...HEAD
[0.13.0]: https://github.com/3dyonic/rerunix/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/3dyonic/rerunix/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/3dyonic/rerunix/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/3dyonic/rerunix/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/3dyonic/rerunix/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/3dyonic/rerunix/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/3dyonic/rerunix/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/3dyonic/rerunix/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/3dyonic/rerunix/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/3dyonic/rerunix/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/3dyonic/rerunix/compare/v0.2.4...v0.3.0
[0.2.4]: https://github.com/3dyonic/rerunix/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/3dyonic/rerunix/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/3dyonic/rerunix/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/3dyonic/rerunix/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/3dyonic/rerunix/releases/tag/v0.2.0
