import { defineConfig } from "tsup";

export default defineConfig({
  entry: { cli: "cli/main.ts" },
  format: ["esm"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  splitting: true,
  sourcemap: false,
  // Runtime dependencies stay external and come from npm; our own code and the sample data are bundled.
  external: ["next", "@modelcontextprotocol/sdk", "zod", "yaml"],
});
