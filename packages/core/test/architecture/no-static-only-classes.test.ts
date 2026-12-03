import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoStaticOnlyClasses } from "./no-static-only-classes.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no exported class whose members are all static", () => {
  it("reports nothing in the worked example, whose classes are empty or have instance methods", () => {
    expect(
      new NoStaticOnlyClasses(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports exported classes of static members only, in core, the CLI and the app", () => {
    const root = new FixtureTree({
      "packages/core/src/index.ts": [
        "export class Paths {",
        "  static join(a: string, b: string) {",
        "    return a + b;",
        "  }",
        "}",
        "",
      ].join("\n"),
      "packages/cli/src/format.ts": [
        "export class Format {",
        "  private constructor() {}",
        "  static readonly WIDTH = 80;",
        "  static {",
        "    Format.ready = true;",
        "  }",
        "  static ready = false;",
        "  static get width() {",
        "    return Format.WIDTH;",
        "  }",
        "}",
        "class Listed {",
        "  static one() {",
        "    return 1;",
        "  }",
        "}",
        "export { Listed };",
        "",
      ].join("\n"),
      "packages/app/src/keys.ts": [
        "export default class {",
        "  static key() {",
        '    return "k";',
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoStaticOnlyClasses(root).violations()).toEqual([
      "packages/app/src/keys.ts: default",
      "packages/cli/src/format.ts: Format",
      "packages/cli/src/format.ts: Listed",
      "packages/core/src/index.ts: Paths",
    ]);
  });

  it("reports nothing for static factories beside instance behaviour, stateful constructors, subclasses or unexported classes", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/shared/commit-id.value-object.ts": [
        "export class CommitId {",
        "  private constructor(readonly value: string) {}",
        "  static of(value: string) {",
        "    return new CommitId(value);",
        "  }",
        "}",
        "export class Counter {",
        "  static zero() {",
        "    return new Counter();",
        "  }",
        "  count = 0;",
        "}",
        "export class Holder {",
        "  constructor(value: string) {",
        "    Holder.last = value;",
        "  }",
        "  static last = '';",
        "}",
        "export class Special extends Error {",
        "  static code = 1;",
        "}",
        "class Hidden {",
        "  static one() {",
        "    return 1;",
        "  }",
        "}",
        "export class Empty {}",
        "export interface Shape {",
        "  size(): number;",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoStaticOnlyClasses(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-static-only-classes", (root) =>
        new NoStaticOnlyClasses(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-static-only-classes-sensor-structure",
        (root) =>
          new NoStaticOnlyClasses(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
