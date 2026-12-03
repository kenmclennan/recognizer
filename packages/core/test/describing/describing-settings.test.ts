import { describe, expect, it } from "vitest";
import {
  DescriberRef,
  InvalidRequest,
  ReadDescribingSettingsUseCase,
} from "../../src/index.js";
import { AT, DescribingWorld } from "./describing-world.js";

function run(world: DescribingWorld) {
  const { describer } = world.describer.locate();

  return new ReadDescribingSettingsUseCase(world.describer).read(
    describer ?? new DescriberRef([], ""),
    AT,
  );
}

function messagesOf(action: () => unknown): string[] {
  try {
    action();
  } catch (error) {
    if (error instanceof InvalidRequest) {
      return error.messages;
    }

    throw error;
  }

  return [];
}

describe("ReadDescribingSettingsUseCase", () => {
  it("refuses an unset placeholder and accepts a stored value for it", () => {
    const world = new DescribingWorld();

    world.describer.command = [
      "quill",
      "run",
      "--model",
      "{model}",
      "{request}",
    ];
    world.describer.publishedSettings = [];
    world.describer.stored = {};

    expect(messagesOf(() => run(world)).join(" ")).toMatch(/describing\.model/);

    world.describer.stored = { model: "opus" };

    expect(run(world).values.model).toBe("opus");
  });

  it("refuses a bad stored batch size naming it", () => {
    const world = new DescribingWorld();

    world.describer.stored = { batch_size: 17 };

    expect(messagesOf(() => run(world)).join(" ")).toMatch(
      /describing\.batch_size/,
    );
  });

  it("passes the prices through", () => {
    const world = new DescribingWorld();

    world.describer.prices = { opus: { input: 4, output: 20 } };

    expect(run(world).prices).toEqual({ opus: { input: 4, output: 20 } });
  });

  it("resolves some keys from defaults and some from storage in one call", () => {
    const world = new DescribingWorld();

    world.describer.stored = { effort: "low", batch_size: 2 };

    expect(run(world)).toMatchObject({
      concurrentRuns: 2,
      values: { model: "quill", effort: "low" },
    });
  });
});
