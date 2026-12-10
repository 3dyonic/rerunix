import { describe, expect, it } from "vitest";
import { release, scrub } from "../scripts/changelog.mjs";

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
