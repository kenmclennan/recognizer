import { describe, expect, it } from "vitest";
import { InstalledPlugin } from "../../src/domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../src/domain/plugins/plugin-manifest.value-object.js";
import { PublishedPrinciples } from "../../src/domain/plugins/published-principles.value-object.js";
import type { Principle } from "../../src/domain/principles.js";

function plugin(
  kind: PluginKind,
  name: string,
  principles?: Principle[],
): InstalledPlugin {
  return new InstalledPlugin({
    kind,
    name,
    command: `recognizer-${name}`,
    manifest: {
      kind,
      name,
      ...(principles === undefined ? {} : { principles }),
    } as InstalledPlugin["manifest"],
    judgement: "current",
    schema: "current",
  });
}

const first = { id: "one", name: "One" };
const second = { id: "two", name: "Two" };
const third = { id: "three", name: "Three" };

describe("PublishedPrinciples.of", () => {
  it("orders sensors by plugin name whatever the input order", () => {
    const found = PublishedPrinciples.of([
      plugin("sensor", "mutation", [second]),
      plugin("sensor", "crap", [first]),
    ]).merged();

    expect(found).toEqual([first, second]);
  });

  it("takes nothing from a sensor that publishes none", () => {
    expect(
      PublishedPrinciples.of([
        plugin("sensor", "bare"),
        plugin("sensor", "crap", [first]),
      ]).merged(),
    ).toEqual([first]);
  });

  it("skips a scanner that carries principles", () => {
    expect(
      PublishedPrinciples.of([
        plugin("scanner", "python", [first]),
        plugin("describer", "claude", [second]),
      ]).merged(),
    ).toEqual([]);
  });

  it("merges three sensors, keeping the first entry of a repeated id", () => {
    const found = PublishedPrinciples.of([
      plugin("sensor", "zeta", [third]),
      plugin("sensor", "beta", [{ id: "one", name: "Repeated" }]),
      plugin("sensor", "alpha", [first, second]),
      plugin("sensor", "bare"),
    ]).merged();

    expect(found).toEqual([first, second, third]);
  });
});

describe("PublishedPrinciples.merged", () => {
  it("merges_named_sources_in_name_order", () => {
    const later = { id: "one", name: "Later One" };
    const found = new PublishedPrinciples([
      { name: "zeta", principles: [later, third] },
      { name: "bare" },
      { name: "alpha", principles: [first, second] },
    ]).merged();

    expect(found).toEqual([first, second, third]);
    expect(found.filter((one) => one.id === "one")).toHaveLength(1);
  });
});
