import { describe, expect, it } from "vitest";
import {
  AppSettingValues,
  CoreSettings,
  StoredSection,
} from "../../src/index.js";

const batch = CoreSettings.machine().setting("describing.batch_size");
const spend = CoreSettings.machine().setting("describing.confirm_above_usd");
const setup = CoreSettings.machine().setting("setup.model");

describe("describingValues", () => {
  it("gives core's defaults when nothing is stored", () => {
    expect(StoredSection.of({}).describingValues()).toEqual({
      batch_size: batch.default,
      confirm_above_usd: spend.default,
    });
  });

  it("mixes a stored batch size with the default threshold", () => {
    expect(
      StoredSection.of({ batch_size: 9 }).describingValues(),
    ).toMatchObject({
      batch_size: 9,
      confirm_above_usd: spend.default,
    });
  });
});

describe("describingProblem", () => {
  it.each([
    ["batch_size", batch.maximum as number],
    ["confirm_above_usd", spend.maximum as number],
  ])("accepts the maximum of %s and refuses one above it", (key, maximum) => {
    expect(
      AppSettingValues.machine().describingProblem({ [key]: maximum }),
    ).toBeNull();
    expect(
      AppSettingValues.machine().describingProblem({ [key]: maximum + 1 }),
    ).toContain(`describing.${key}`);
  });

  it("refuses a present non-number naming the key", () => {
    expect(
      AppSettingValues.machine().describingProblem({ batch_size: "x" }),
    ).toMatch(/^describing\.batch_size/);
    expect(
      AppSettingValues.machine().describingProblem({ confirm_above_usd: "x" }),
    ).toMatch(/^describing\.confirm_above_usd/);
  });

  it("accepts an object with nothing stored", () => {
    expect(AppSettingValues.machine().describingProblem({})).toBeNull();
  });
});

describe("setup values", () => {
  it("defaults the model to core's entry and keeps a stored one", () => {
    expect(StoredSection.of({}).setupValues()).toEqual({
      model: setup.default,
    });
    expect(StoredSection.of({ model: "mine" }).setupValues()).toEqual({
      model: "mine",
    });
  });

  it("refuses a bad model and accepts none", () => {
    expect(AppSettingValues.machine().setupProblem({})).toBeNull();
    expect(AppSettingValues.machine().setupProblem({ model: "a b" })).toMatch(
      /^setup\.model/,
    );
  });
});
