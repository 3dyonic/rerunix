export function scrub(text: string): string;
export function release(
  text: string,
  version: string,
  generate: () => string,
): { changelog: string; notes: string; source: "kept" | "unreleased" | "generated" };
export function whatsNew(readme: string, version: string, content: string): string;
