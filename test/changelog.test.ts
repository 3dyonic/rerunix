import { describe, expect, it } from "vitest";
import { release, scrub, whatsNew } from "../scripts/changelog.mjs";

const BASE = `# Changelog

Intro.

## [Unreleased]

## [0.2.0]

### Added

- First.

[Unreleased]: https://github.com/3dyonic/rerunix/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/3dyonic/rerunix/releases/tag/v0.2.0
`;

describe("changelog on release", () => {
  it("writes the section from the merged PR titles when nothing is written by hand", () => {
    const out = release(BASE, "0.2.1", () => "### Changed\n\n- Scan: reads more folders ([#40](https://github.com/3dyonic/rerunix/pull/40))\n");
    expect(out.source).toBe("generated");
    expect(out.changelog).toContain("## [Unreleased]\n\n## [0.2.1]\n\n### Changed\n\n- Scan: reads more folders");
    expect(out.changelog).toContain("[Unreleased]: https://github.com/3dyonic/rerunix/compare/v0.2.1...HEAD");
    expect(out.changelog).toContain("[0.2.1]: https://github.com/3dyonic/rerunix/compare/v0.2.0...v0.2.1");
    expect(out.notes).toContain("**Full list of changes:** https://github.com/3dyonic/rerunix/compare/v0.2.0...v0.2.1");
  });

  it("moves hand-written [Unreleased] text to the version and leaves [Unreleased] empty", () => {
    const text = BASE.replace("## [Unreleased]\n", "## [Unreleased]\n\n### Fixed\n\n- By hand.\n");
    const out = release(text, "0.2.1", () => {
      throw new Error("must not generate");
    });
    expect(out.source).toBe("unreleased");
    expect(out.changelog).toContain("## [Unreleased]\n\n## [0.2.1]\n\n### Fixed\n\n- By hand.");
  });

  it("keeps a section that is already written for the version", () => {
    const out = release(BASE, "0.2.0", () => {
      throw new Error("must not generate");
    });
    expect(out.source).toBe("kept");
    expect(out.changelog).toBe(BASE);
    expect(out.notes).toContain("- First.");
    expect(out.notes).toContain("releases/tag/v0.2.0");
  });

  it("says so when a release has nothing for users", () => {
    const out = release(BASE, "0.2.1", () => "");
    expect(out.notes).toMatch(/^Maintenance only\./);
  });

  it("never lets tracker keys, private links or dates through", () => {
    const out = release(BASE, "0.2.1", () => "- RER-70: Scan (RER-71, RER-72) on 2026-12-10 https://claude.ai/code/x https://www.figma.com/design/y\n");
    expect(out.changelog).not.toMatch(/RER-\d|claude\.ai|figma\.com|2026-12-10/);
    expect(scrub("- RER-114, RER-90: skill-only findings")).toBe("- skill-only findings");
  });
});

describe("what's new in the packaged README", () => {
  const README = "<h1>Rerunix</h1>\n\nIntro.\n\n## Use it\n\nnpx rerunix\n";
  const section = "### Added\n\n- A check.";

  it("puts the version's section above the first heading, with a link to every version", () => {
    const out = whatsNew(README, "0.2.5", section);
    expect(out).toBe(
      "<h1>Rerunix</h1>\n\nIntro.\n\n## What's new in 0.2.5\n\n### Added\n\n- A check.\n\nEvery version: [CHANGELOG.md](https://github.com/3dyonic/rerunix/blob/main/CHANGELOG.md).\n\n## Use it\n\nnpx rerunix\n",
    );
  });

  it("replaces an earlier section, so a second run changes nothing", () => {
    const once = whatsNew(README, "0.2.5", section);
    expect(whatsNew(once, "0.2.5", section)).toBe(once);
    const next = whatsNew(once, "0.2.6", "### Fixed\n\n- A bug.");
    expect(next).not.toContain("0.2.5");
    expect(next.match(/## What's new in/g)).toHaveLength(1);
    expect(next).toContain("## Use it");
  });

  it("adds the section at the end of a README with no heading", () => {
    expect(whatsNew("Just text.\n", "1.0.0", "- One.")).toMatch(/^Just text\.\n\n## What's new in 1\.0\.0\n\n- One\.\n/);
  });
});
