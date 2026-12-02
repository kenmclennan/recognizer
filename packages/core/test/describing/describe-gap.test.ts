import { describe, expect, it } from "vitest";
import { FindDescribeGapUseCase } from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { AT, DescribingWorld } from "./describing-world.js";

describe("the filesystem repositories plan reads", () => {
  it("reads no lines when no describer is registered", () => {
    const world = new DescribingWorld();
    const { structure } = createFakes();

    world.describer.registered = false;

    expect(
      new FindDescribeGapUseCase({
        structure,
        describer: world.describer,
        responsibilities: world.responsibilities,
      }).find(AT, ["a.py"]),
    ).toBeNull();
  });
});
