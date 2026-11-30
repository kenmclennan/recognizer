import { describe, expect, it } from "vitest";
import { InvalidRequest, saveView } from "../../src/index.js";
import { VisualisationWorld, viewOf } from "./world.js";

describe("saveView", () => {
  it("writes the view under a checked name", () => {
    const world = new VisualisationWorld();
    const view = viewOf([{ kind: "pick", module: "a.py" }]);

    expect(saveView(world.ports, { root: "/r", name: "mine", view })).toEqual({
      view: "mine",
    });
    expect(world.views.written).toEqual(["mine"]);
    expect(world.views.views.get("mine")).toBe(view);
  });

  it("refuses an invalid name and writes nothing", () => {
    const world = new VisualisationWorld();
    const view = viewOf([{ kind: "pick", module: "a.py" }]);

    expect(() =>
      saveView(world.ports, { root: "/r", name: "../x", view }),
    ).toThrow(InvalidRequest);
    expect(world.views.written).toEqual([]);
  });

  it("overwrites an existing view", () => {
    const world = new VisualisationWorld();
    const first = viewOf([{ kind: "pick", module: "a.py" }]);
    const second = viewOf([{ kind: "pick", module: "b.py" }]);

    saveView(world.ports, { root: "/r", name: "mine", view: first });
    saveView(world.ports, { root: "/r", name: "mine", view: second });

    expect(world.views.views.get("mine")).toBe(second);
    expect(world.views.written).toEqual(["mine", "mine"]);
  });
});
