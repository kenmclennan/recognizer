import { describe, expect, it } from "vitest";
import { PluginOrder } from "../../src/index.js";

const plugin = (name: string, display: string) => ({ name, display });

describe("PluginOrder", () => {
  it("orders Zed, C.R.A.P. and claude by display ignoring case", () => {
    const ordered = new PluginOrder([
      plugin("zed", "Zed"),
      plugin("crap", "C.R.A.P."),
      plugin("claude", "claude"),
    ]).sorted();

    expect(ordered.map((one) => one.display)).toEqual([
      "C.R.A.P.",
      "claude",
      "Zed",
    ]);
  });

  it("breaks a tie on the display by the name", () => {
    const ordered = new PluginOrder([
      plugin("b", "Same"),
      plugin("a", "same"),
    ]).sorted();

    expect(ordered.map((one) => one.name)).toEqual(["a", "b"]);
  });

  it("orders by display and not by program name", () => {
    const ordered = new PluginOrder([
      plugin("alpha", "Zeta"),
      plugin("zeta", "Alpha"),
    ]).sorted();

    expect(ordered.map((one) => one.name)).toEqual(["zeta", "alpha"]);
  });
});
