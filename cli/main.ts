import { main } from "./index";

main().catch((e: unknown) => {
  process.stderr.write(`rerunix: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
