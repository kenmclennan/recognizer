import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { ReadonlyCollections } from "./readonly-collections.js";

describe("a readonly domain field holds a readonly collection", () => {
  it("reports readonly fields typed as a mutable Array, Map, Set, Record or index signature, in core, the CLI, the app and the structure sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/run/run.entity.ts": [
        "export class Run {",
        "  readonly steps: string[];",
        "  readonly #index: Map<string, number>;",
        "  constructor(private readonly names: Set<string>) {}",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/domain/repository.ts":
        "export interface Listing {\n  readonly files?: Array<string> | null;\n}\n",
      "packages/cli/src/serve/state.value-object.ts":
        "export type State = { readonly counts: Record<string, number> };\n",
      "packages/app/src/panel.entity.ts":
        "export class Panel {\n  readonly rows: { [key: string]: number };\n}\n",
      "packages/sensor-structure/src/domain/limit.ts":
        "export class Limit {\n  readonly values: (number)[];\n}\n",
    }).root;

    expect(new ReadonlyCollections(root).violations()).toEqual([
      "packages/app/src/panel.entity.ts: Panel.rows is a readonly field holding a mutable index signature",
      "packages/cli/src/serve/state.value-object.ts: State.counts is a readonly field holding a mutable Record",
      "packages/core/src/domain/repository.ts: Listing.files is a readonly field holding a mutable Array",
      "packages/core/src/domain/run/run.entity.ts: Run.#index is a readonly field holding a mutable Map",
      "packages/core/src/domain/run/run.entity.ts: Run.names is a readonly field holding a mutable Set",
      "packages/core/src/domain/run/run.entity.ts: Run.steps is a readonly field holding a mutable Array",
      "packages/sensor-structure/src/domain/limit.ts: Limit.values is a readonly field holding a mutable Array",
    ]);
  });

  it("reports nothing for readonly collections, mutable fields, nested types or files outside the domain", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/run/run.entity.ts": [
        "export class Run {",
        "  readonly steps: readonly string[];",
        "  readonly index: ReadonlyMap<string, number>;",
        "  readonly names: ReadonlySet<string>;",
        "  readonly counts: Readonly<Record<string, number>>;",
        "  readonly rows: { readonly [key: string]: number };",
        "  readonly read: () => string[];",
        "  readonly scope: { skip: string[] };",
        "  pending: string[];",
        "  constructor(names: Set<string>) {}",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/application/run/start/start.use-case.ts":
        "export class StartUseCase {\n  readonly steps: string[] = [];\n}\n",
      "packages/cli/src/serve/watch.ts":
        "export class Watch {\n  readonly seen: Set<string> = new Set();\n}\n",
    }).root;

    expect(new ReadonlyCollections(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("readonly-collections", (repositoryRoot) =>
        new ReadonlyCollections(repositoryRoot).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
