import { describe, expect, it } from "vitest";
import { LookUpViewUseCase } from "../../src/index.js";
import { VisualisationWorld, viewOf } from "./world.js";

describe("lookUpView", () => {
  it("lookUpView_reads_valid_and_exists", () => {
    const world = new VisualisationWorld();
    const asked: string[] = [];
    const exists = world.views.exists.bind(world.views);

    world.views.views.set(
      "overview",
      viewOf([{ kind: "pick", module: "a.py" }]),
    );
    world.views.exists = (root, name) => {
      asked.push(name.value);

      return exists(root, name);
    };

    expect(
      new LookUpViewUseCase(world.ports).execute({
        root: "/r",
        name: "overview",
      }),
    ).toEqual({
      valid: true,
      exists: true,
    });
    expect(
      new LookUpViewUseCase(world.ports).execute({ root: "/r", name: "gone" }),
    ).toEqual({
      valid: true,
      exists: false,
    });
    expect(
      new LookUpViewUseCase(world.ports).execute({ root: "/r", name: "../x" }),
    ).toEqual({
      valid: false,
      exists: false,
    });
    expect(asked).toEqual(["overview", "gone"]);
  });
});
