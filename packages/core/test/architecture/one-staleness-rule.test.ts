import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { OneStalenessRule, STALENESS_HOME } from "./one-staleness-rule.js";

describe("whether a sensor's result is stale is decided by Staleness alone", () => {
  it("reports a recorded input compared with a hash outside Staleness, in any scanned layer", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/run/held.value-object.ts":
        "const fresh = measured.inputs?.[id] === hash;\n",
      "packages/cli/src/freshness.ts":
        "const fresh = hashes.get(id) !== result.inputs[id];\n",
      "packages/app/src/scan-freshness.ts":
        "if (doc.inputs[path] == current) {}\n",
      "packages/sensor-structure/src/overlay.ts":
        "const same = overlay.inputs[key] !== hash;\n",
    }).root;

    expect(new OneStalenessRule(root).violations()).toEqual([
      "packages/app/src/scan-freshness.ts: compares a recorded input",
      "packages/cli/src/freshness.ts: compares a recorded input",
      "packages/core/src/domain/run/held.value-object.ts: compares a recorded input",
      "packages/sensor-structure/src/overlay.ts: compares a recorded input",
    ]);
  });

  it("reports nothing for Staleness itself, a presence test or a different field", () => {
    const other = "packages/core/src/domain/sensing/coverage.value-object.ts";
    const root = new FixtureTree({
      [STALENESS_HOME]: "const fresh = measured.inputs?.[id] === hash;\n",
      [other]: [
        "const measured = result.inputs?.[id] !== undefined;",
        "const same = result.hashes[id] === hash;",
        'const text = "inputs[id] === hash";',
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, other))).toBe(true);
    expect(new OneStalenessRule(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("one-staleness-rule", (root) =>
        new OneStalenessRule(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
