# Working on Rerunix

This file is not shipped in the npm package. User-facing copy (README, CLI output, app screens) never names the tech stack.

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
