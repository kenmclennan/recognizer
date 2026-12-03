import { describe, expect, it } from "vitest";
import { DomainTypesAreClasses } from "./domain-types-are-classes.js";
import { FixtureTree, RealTree } from "./fixture-tree.js";

describe("every entity and value object file exports a class", () => {
  it("reports entity and value object files that export no class, in core, the CLI, the app and the structure sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/run/poll.value-object.ts":
        "export const POLL_MS = 250;\n",
      "packages/core/src/domain/sensing/plan.entity.ts":
        "export interface Plan {\n  readonly name: string;\n}\n",
      "packages/cli/src/serve/state.value-object.ts":
        "export type State = { revision: number };\n",
      "packages/app/src/panel.value-object.ts":
        "class Panel {}\nexport const panel = new Panel();\n",
      "packages/sensor-structure/src/domain/limit.value-object.ts":
        "export function limit(): number {\n  return 1;\n}\n",
    }).root;

    expect(new DomainTypesAreClasses(root).violations()).toEqual([
      "packages/app/src/panel.value-object.ts: exports no class",
      "packages/cli/src/serve/state.value-object.ts: exports no class",
      "packages/core/src/domain/run/poll.value-object.ts: exports no class",
      "packages/core/src/domain/sensing/plan.entity.ts: exports no class",
      "packages/sensor-structure/src/domain/limit.value-object.ts: exports no class",
    ]);
  });

  it("reports nothing for files exporting a class directly or by name, nor for files of other roles", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/run/run.entity.ts": [
        "export interface RunView {",
        "  readonly id: string;",
        "}",
        "export class Run {",
        "  constructor(readonly id: string) {}",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/domain/run/limit.value-object.ts": [
        "class Limit {",
        "  constructor(readonly value: number) {}",
        "}",
        "export { Limit };",
        "",
      ].join("\n"),
      "packages/core/src/domain/sensing/sensors.port.ts":
        "export interface Sensors {\n  run(): void;\n}\n",
      "packages/cli/src/serve/watch.ts": "export const IDLE_MS = 1000;\n",
    }).root;

    expect(new DomainTypesAreClasses(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("domain-types-are-classes", (root) =>
        new DomainTypesAreClasses(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
