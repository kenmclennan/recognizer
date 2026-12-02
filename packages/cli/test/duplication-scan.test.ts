import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../src/cli.js";
import { REPO } from "./helpers.js";
import { fakeIo, PYTHON, ROOT, scanJson } from "./support/scan-fake-io.js";

const COMMIT = "abc123";
const HASH = "0".repeat(64);
const SOURCE = readFileSync(
  join(REPO, "fixtures/duplication/sample/app/pricing.py"),
  "utf8",
);
const CACHE = `${ROOT}/.recognizer/cache/scan.python.json`;
const STRUCTURE = `${ROOT}/.recognizer/cache/findings/structure.json`;

function scanDocument(): string {
  return scanJson(0, 0, {
    commit: COMMIT,
    modified: false,
    files: [{ path: "app/pricing.py", hash: HASH }],
    modules: [
      { id: "app/pricing.py", language: "python", kind: "module", members: [] },
    ],
  });
}

function repository(extra: Record<string, string> = {}) {
  return fakeIo({
    commit: COMMIT,
    files: {
      [`${ROOT}/app/pricing.py`]: SOURCE,
      [CACHE]: scanDocument(),
      ...extra,
    },
    scanners: { [PYTHON]: { output: scanDocument() } },
  });
}

describe("the scan driver and duplication", () => {
  it("writes no structure document when the structure sensor is off", async () => {
    const fake = repository({
      [`${ROOT}/.recognizer/config.yaml`]: "sensors:\n  structure: off\n",
    });

    expect(await run(["scan", ROOT], fake.io)).toBe(0);
    expect(fake.files.has(STRUCTURE)).toBe(false);
  });

  it("refuses --sense duplication and names the structure sensor", async () => {
    const fake = repository();

    expect(await run(["scan", ROOT, "--sense", "duplication"], fake.io)).toBe(
      2,
    );
    expect(fake.err()).toContain(
      "duplication is not a sensor: the structure sensor checks it, set under sensors.structure.duplication",
    );
  });
});
