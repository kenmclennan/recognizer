import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const VENDOR = /claude|anthropic|openai|gemini|codex/i;

function sourcesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourcesUnder(path);
    }

    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("vendor-neutral source", () => {
  it("no vendor name appears in core or app TypeScript source", () => {
    const files = [
      ...sourcesUnder(join(ROOT, "packages/core/src")),
      ...sourcesUnder(join(ROOT, "packages/app/src")),
    ];
    const offending: string[] = [];

    for (const file of files) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, at) => {
          if (VENDOR.test(line)) {
            offending.push(`${file.slice(ROOT.length + 1)}:${at + 1}`);
          }
        });
    }

    expect(files.length).toBeGreaterThan(400);
    expect(VENDOR.test("Claude")).toBe(true);
    expect(offending).toEqual([]);
  });
});
