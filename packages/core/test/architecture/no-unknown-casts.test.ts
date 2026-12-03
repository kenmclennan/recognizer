import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { NoUnknownCasts } from "./no-unknown-casts.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no value is cast through unknown", () => {
  it("reports each cast through unknown in core, the CLI, the app and the structure sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/shared/process.port.ts":
        "const limits = given as unknown as PluginLimits;\n",
      "packages/cli/src/adapters/plugins/sensors-adapter.ts": [
        "const one = (limits as unknown as Limits).readCommandOf;",
        "const two = value as unknown as Record<string, unknown>;",
        "",
      ].join("\n"),
      "packages/app/src/app-root.ts":
        "const timer = setTimeout(run, 0) as unknown as number;\n",
      "packages/sensor-structure/src/run.ts":
        "const settings = read() as unknown as Settings;\n",
    }).root;

    expect(new NoUnknownCasts(root).violations()).toEqual([
      "packages/app/src/app-root.ts: as unknown as number",
      "packages/cli/src/adapters/plugins/sensors-adapter.ts: as unknown as Limits",
      "packages/cli/src/adapters/plugins/sensors-adapter.ts: as unknown as Record<string, unknown>",
      "packages/core/src/domain/shared/process.port.ts: as unknown as PluginLimits",
    ]);
    expect(new NoUnknownCasts(root, [SENSOR_STRUCTURE]).violations()).toEqual([
      "packages/sensor-structure/src/run.ts: as unknown as Settings",
    ]);
  });

  it("reports nothing for a single cast, a cast to unknown or a cast from a narrowed value", () => {
    const root = new FixtureTree({
      "packages/cli/src/scan.ts": [
        "const scan = value as ScanDoc;",
        "const raw = scan as unknown;",
        "const kept = (value as Record<string, unknown>) as Facts;",
        "",
      ].join("\n"),
    }).root;

    expect(new NoUnknownCasts(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-unknown-casts", (root) =>
        new NoUnknownCasts(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-unknown-casts-sensor-structure", (root) =>
        new NoUnknownCasts(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
