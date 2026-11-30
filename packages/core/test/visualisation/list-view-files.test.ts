import { describe, expect, it } from "vitest";
import { listViewFiles } from "../../src/index.js";
import { VisualisationWorld, viewOf } from "./world.js";

describe("listViewFiles", () => {
  it("lists every name with its stored text", () => {
    const world = new VisualisationWorld();

    world.views.views.set("b", viewOf([{ kind: "pick", module: "b.py" }]));
    world.views.views.set("a", viewOf([{ kind: "pick", module: "a.py" }]));

    const listing = listViewFiles(world.ports, { root: "/r" });

    expect(listing.views.map((view) => view.name)).toEqual(["a", "b"]);
    expect(listing.views[0]?.text).toBe(world.views.text("/r", "a"));
    expect(listing.views[1]?.text).toBe(world.views.text("/r", "b"));
    expect(listing.refused).toEqual([]);
  });

  it("lists a file that fails validation with its raw text", () => {
    const world = new VisualisationWorld();

    world.views.invalid.set("broken", ["view broken is not valid JSON"]);
    world.views.texts.set("broken", "{ nope");

    expect(listViewFiles(world.ports, { root: "/r" })).toEqual({
      views: [{ name: "broken", text: "{ nope" }],
      refused: [],
    });
  });

  it("names a file it cannot read in refused and lists the rest", () => {
    const world = new VisualisationWorld();

    for (const name of ["a", "b", "c"]) {
      world.views.views.set(name, viewOf([{ kind: "pick", module: "a.py" }]));
    }

    const text = world.views.text.bind(world.views);

    world.views.text = (root, name) => {
      if (name === "b") {
        throw new Error("boom");
      }

      return text(root, name);
    };

    const listing = listViewFiles(world.ports, { root: "/r" });

    expect(listing.views.map((view) => view.name)).toEqual(["a", "c"]);
    expect(listing.refused).toHaveLength(1);
    expect(listing.refused[0]).toMatch(/^b: .*boom/);
  });

  it("returns empty lists for a folder with no views", () => {
    const world = new VisualisationWorld();

    expect(listViewFiles(world.ports, { root: "/r" })).toEqual({
      views: [],
      refused: [],
    });
  });

  it("refuses every name when every read throws", () => {
    const world = new VisualisationWorld();

    world.views.views.set("a", viewOf([{ kind: "pick", module: "a.py" }]));
    world.views.views.set("b", viewOf([{ kind: "pick", module: "a.py" }]));
    world.views.text = () => {
      throw new Error("denied");
    };

    const listing = listViewFiles(world.ports, { root: "/r" });

    expect(listing.views).toEqual([]);
    expect(listing.refused).toEqual(["a: denied", "b: denied"]);
  });
});
