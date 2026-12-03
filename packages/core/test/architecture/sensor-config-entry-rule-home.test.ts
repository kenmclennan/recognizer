import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { realTreeComparison, writeTree } from "./fixture-tree.js";
import {
  SENSOR_CONFIG_ENTRY_HOME,
  sensorConfigEntryRuleHome,
} from "./sensor-config-entry-rule-home.js";

describe("the sensors entry rule lives on SensorConfigEntry alone", () => {
  it("reports a command test outside SensorConfigEntry, in any scanned layer", () => {
    const root = writeTree({
      "packages/core/src/application/plugins/services/area.service.ts":
        'const plain = (entry: object) => !("command" in entry);\n',
      "packages/app/src/setup.ts": "const ok = 'command' in {};\n",
      "packages/sensor-structure/src/run.ts": 'if ("command" in entry) {}\n',
    });

    expect(sensorConfigEntryRuleHome(root)).toEqual([
      'packages/app/src/setup.ts: "command" in',
      'packages/core/src/application/plugins/services/area.service.ts: "command" in',
      'packages/sensor-structure/src/run.ts: "command" in',
    ]);
  });

  it("reports nothing for SensorConfigEntry itself or for other keys", () => {
    const other = "packages/cli/src/plugins.ts";
    const root = writeTree({
      [SENSOR_CONFIG_ENTRY_HOME]: 'const mapping = !("command" in value);\n',
      [other]: [
        'const named = "name" in entry;',
        "const run = entry.command !== undefined;",
        'const text = "command in entry";',
        "",
      ].join("\n"),
    });

    expect(existsSync(join(root, other))).toBe(true);
    expect(sensorConfigEntryRuleHome(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison(
        "sensor-config-entry-rule-home",
        sensorConfigEntryRuleHome,
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
