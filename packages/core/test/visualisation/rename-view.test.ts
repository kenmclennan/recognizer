import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  RenameViewUseCase,
  RepositoryRoot,
} from "../../src/index.js";
import { VisualisationWorld, viewOf } from "./world.js";

function worldWith(...names: string[]): VisualisationWorld {
  const world = new VisualisationWorld();

  for (const name of names) {
    world.views.views.set(
      name,
      viewOf([{ kind: "pick", module: `${name}.py` }]),
    );
  }

  return world;
}

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidRequest);

    return (error as InvalidRequest).messages.join("\n");
  }

  throw new Error("did not throw");
}

describe("renameView", () => {
  it("moves the view", () => {
    const world = worldWith("old");
    const view = world.views.views.get("old");

    expect(
      new RenameViewUseCase(world.ports).execute({
        root: RepositoryRoot.of("/r"),
        from: "old",
        to: "new",
      }),
    ).toEqual({
      from: "old",
      to: "new",
    });
    expect([...world.views.views.keys()]).toEqual(["new"]);
    expect(world.views.views.get("new")).toBe(view);
    expect(world.views.renamed).toEqual([{ from: "old", to: "new" }]);
  });

  it("refuses a missing source", () => {
    const world = worldWith("other");

    expect(
      messageOf(() =>
        new RenameViewUseCase(world.ports).execute({
          root: RepositoryRoot.of("/r"),
          from: "old",
          to: "new",
        }),
      ),
    ).toBe("no such view: old");
    expect([...world.views.views.keys()]).toEqual(["other"]);
  });

  it("refuses a taken target", () => {
    const world = worldWith("old", "new");

    expect(
      messageOf(() =>
        new RenameViewUseCase(world.ports).execute({
          root: RepositoryRoot.of("/r"),
          from: "old",
          to: "new",
        }),
      ),
    ).toBe("view already exists: new");
    expect([...world.views.views.keys()]).toEqual(["old", "new"]);
  });

  it("refuses an invalid name on either side", () => {
    const world = worldWith("old");

    expect(
      messageOf(() =>
        new RenameViewUseCase(world.ports).execute({
          root: RepositoryRoot.of("/r"),
          from: "../old",
          to: "new",
        }),
      ),
    ).toContain("invalid view name: ../old");
    expect(
      messageOf(() =>
        new RenameViewUseCase(world.ports).execute({
          root: RepositoryRoot.of("/r"),
          from: "old",
          to: "a/b",
        }),
      ),
    ).toContain("invalid view name: a/b");
    expect([...world.views.views.keys()]).toEqual(["old"]);
    expect(world.views.renamed).toEqual([]);
  });

  it("a rename onto itself is refused", () => {
    const world = worldWith("same");

    expect(
      messageOf(() =>
        new RenameViewUseCase(world.ports).execute({
          root: RepositoryRoot.of("/r"),
          from: "same",
          to: "same",
        }),
      ),
    ).toBe("view already exists: same");
    expect([...world.views.views.keys()]).toEqual(["same"]);
  });
});
