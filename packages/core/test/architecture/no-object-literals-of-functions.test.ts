import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { NoObjectLiteralsOfFunctions } from "./no-object-literals-of-functions.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no module-level object literal of functions, exported or not", () => {
  it("reports a module-level object literal holding a method, an arrow, a function expression or an accessor", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/analysis/policy-rule.value-object.ts": [
        "export const PolicyRule = {",
        "  forbids(rules: string[]) {",
        "    return rules;",
        "  },",
        "};",
        "const inert = { read: async () => [], name: 'inert' };",
        "export const wrapped = { run: function () {} } as const;",
        "let timers = ({ wait: (ms: number) => ms }) satisfies object;",
        "var counted = { get size() { return 1; } };",
        "export default { stop: () => {} };",
        "",
      ].join("\n"),
    }).root;

    expect(new NoObjectLiteralsOfFunctions(root).violations()).toEqual([
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: PolicyRule",
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: counted",
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: default",
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: inert",
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: timers",
      "packages/core/src/domain/analysis/policy-rule.value-object.ts: wrapped",
    ]);
  });

  it("reports nothing for data literals, class instances, nested literals and literals inside functions or classes", () => {
    const root = new FixtureTree({
      "packages/cli/src/composition.ts": [
        "export const NO_DETAIL = { commit: null, rows: [] };",
        "export const LIMITS = { depth: 3, nested: { up: 1 } };",
        "const stop = new NoStop();",
        "export const fn = () => ({ run: () => 1 });",
        "export class Holder {",
        "  readonly ports = { read: () => 1 };",
        "  make() {",
        "    const port = { read: () => 1 };",
        "    return port;",
        "  }",
        "}",
        "export const handlers = [{ run: () => 1 }];",
        "",
      ].join("\n"),
    }).root;

    expect(new NoObjectLiteralsOfFunctions(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-object-literals-of-functions", (root) =>
        new NoObjectLiteralsOfFunctions(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("a new object literal of functions in the structure sensor fails against its baseline", () => {
    const root = new FixtureTree({
      "packages/sensor-structure/src/measure.ts":
        "export const measure = { run: () => 1 };\n",
    }).root;

    expect(
      new RealTree()
        .baseline("no-object-literals-of-functions-sensor-structure")
        .compare(
          new NoObjectLiteralsOfFunctions(root, [
            SENSOR_STRUCTURE,
          ]).violations(),
        ).unlisted,
    ).toEqual(["packages/sensor-structure/src/measure.ts: measure"]);
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-object-literals-of-functions-sensor-structure",
        (root) =>
          new NoObjectLiteralsOfFunctions(root, [
            SENSOR_STRUCTURE,
          ]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
