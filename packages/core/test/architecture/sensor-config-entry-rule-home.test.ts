import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import {
  SENSOR_CONFIG_ENTRY_HOME,
  SensorConfigEntryRuleHome,
} from "./sensor-config-entry-rule-home.js";

describe("the sensors entry rule lives on SensorConfigEntry alone", () => {
  it("reports a command test outside SensorConfigEntry, in any scanned layer", () => {
    const root = new FixtureTree({
      "packages/core/src/application/plugins/services/area.service.ts":
        'const plain = (entry: object) => !("command" in entry);\n',
      "packages/app/src/setup.ts": "const ok = 'command' in {};\n",
      "packages/sensor-structure/src/run.ts": 'if ("command" in entry) {}\n',
    }).root;

    expect(new SensorConfigEntryRuleHome(root).violations()).toEqual([
      'packages/app/src/setup.ts: "command" in',
      'packages/core/src/application/plugins/services/area.service.ts: "command" in',
      'packages/sensor-structure/src/run.ts: "command" in',
    ]);
  });

  it("reports nothing for SensorConfigEntry itself or for other keys", () => {
    const other = "packages/cli/src/plugins.ts";
    const root = new FixtureTree({
      [SENSOR_CONFIG_ENTRY_HOME]: 'const mapping = !("command" in value);\n',
      [other]: [
        'const named = "name" in entry;',
        "const run = entry.command !== undefined;",
        'const text = "command in entry";',
        "",
      ].join("\n"),
    }).root;

    expect(existsSync(join(root, other))).toBe(true);
    expect(new SensorConfigEntryRuleHome(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("sensor-config-entry-rule-home", (root) =>
        new SensorConfigEntryRuleHome(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
