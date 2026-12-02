import { describe, expect, it } from "vitest";
import {
  type InstalledPlugin,
  type PluginKind,
  policyNarrowedSensors,
} from "../../src/index.js";

function plugin(
  kind: PluginKind,
  name: string,
  narrowed?: boolean,
): InstalledPlugin {
  return {
    kind,
    name,
    command: `recognizer-${name}`,
    manifest: {
      kind,
      name,
      ...(narrowed === undefined ? {} : { narrowed_by_policy: narrowed }),
    } as InstalledPlugin["manifest"],
    judgement: "current",
    schema: "current",
  };
}

describe("policyNarrowedSensors", () => {
  it("names only the sensors that declare narrowed_by_policy true, sorted", () => {
    expect(
      policyNarrowedSensors([
        plugin("sensor", "zeta", true),
        plugin("sensor", "alpha", true),
        plugin("sensor", "beta", false),
        plugin("sensor", "gamma"),
        plugin("describer", "delta", true),
      ]),
    ).toEqual(["alpha", "zeta"]);
  });

  it("names none when no plugin declares it", () => {
    expect(
      policyNarrowedSensors([
        plugin("sensor", "beta", false),
        plugin("sensor", "gamma"),
      ]),
    ).toEqual([]);
  });
});
