import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  // Tests never read this machine's own Claude Code folder.
  test: { include: ["test/**/*.test.ts"], environment: "node", env: { RERUNIX_CLAUDE_HOME: "off" } },
});
