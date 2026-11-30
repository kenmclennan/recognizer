import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../src/setup-modal-view.ts", import.meta.url)),
  "utf8",
);

describe("setup modal tests step wording", () => {
  it("words the tests step without coverage", () => {
    for (const text of [
      "Needs your tests run. The next step sets that up.",
      " your tests. These are the test runners found in the repository",
      "Every command ran and left its results",
    ]) {
      expect(source).toContain(text);
    }

    expect(source.toLowerCase()).not.toContain("coverage");
  });
});
