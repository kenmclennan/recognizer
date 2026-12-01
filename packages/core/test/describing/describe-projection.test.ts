import { describe, expect, it } from "vitest";
import {
  FIXED_INPUT_TOKENS,
  OUTPUT_TOKENS_PER_MODULE,
  projectDescribe,
} from "../../src/index.js";
import { PRICES } from "../fakes/prices.js";

function request(characters: number): string {
  return "x".repeat(characters - 2);
}

describe("projectDescribe", () => {
  it("sums request tokens plus the fixed part and prices them at haiku", () => {
    const projection = projectDescribe(
      [request(3000), request(600)],
      { model: "haiku" },
      PRICES,
    );

    expect(projection).toEqual({
      modules: 2,
      model: "haiku",
      input_tokens: 1000 + FIXED_INPUT_TOKENS + (200 + FIXED_INPUT_TOKENS),
      output_tokens: 2 * OUTPUT_TOKENS_PER_MODULE,
      cost_usd: 0.0004,
    });
    expect(projection.input_tokens).toBe(3000);
    expect(projection.output_tokens).toBe(160);
  });

  it("prices claude-sonnet-5-5 and Sonnet as sonnet", () => {
    const one = [request(3000)];
    const expected = projectDescribe(one, { model: "sonnet" }, PRICES).cost_usd;

    expect(expected).not.toBeNull();
    expect(
      projectDescribe(one, { model: "claude-sonnet-5-5" }, PRICES).cost_usd,
    ).toBe(expected);
    expect(projectDescribe(one, { model: "Sonnet" }, PRICES).cost_usd).toBe(
      expected,
    );
    expect(
      projectDescribe(one, { model: "claude-haiku-5-5" }, PRICES).cost_usd,
    ).toBe(projectDescribe(one, { model: "haiku" }, PRICES).cost_usd);
  });

  it("gives a null cost for a model in no family", () => {
    expect(
      projectDescribe([request(300)], { model: "mystery" }, PRICES).cost_usd,
    ).toBeNull();
    expect(
      projectDescribe([request(300)], { model: "haikuz" }, PRICES).cost_usd,
    ).toBeNull();
  });

  it("prices from the table it is handed and gives null for an unlisted model or no table", () => {
    const alpha = { alpha: { input: 1, output: 2 } };
    const one = [request(3000)];

    expect(
      projectDescribe(one, { model: "alpha-1" }, alpha).cost_usd,
    ).not.toBeNull();
    expect(
      projectDescribe(one, { model: "alpha" }, alpha).cost_usd,
    ).not.toBeNull();
    expect(projectDescribe(one, { model: "beta" }, alpha).cost_usd).toBeNull();
    expect(
      projectDescribe(one, { model: "alpha" }, undefined).cost_usd,
    ).toBeNull();
    expect(projectDescribe(one, { model: "haiku" }, alpha).cost_usd).toBeNull();
  });

  it("projects nothing for no requests", () => {
    expect(projectDescribe([], { model: "haiku" }, PRICES)).toEqual({
      modules: 0,
      model: "haiku",
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: 0,
    });
  });

  it("prices from the first value that names a family", () => {
    const one = [request(300)];
    const projection = projectDescribe(
      one,
      { effort: "low", model: "claude-sonnet-4" },
      PRICES,
    );

    expect(projection.cost_usd).toBe(
      projectDescribe(one, { model: "sonnet" }, PRICES).cost_usd,
    );
    expect(projection.model).toBe("claude-sonnet-4");

    const unmatched = projectDescribe(one, { effort: "low", n: 3 }, PRICES);

    expect(unmatched.cost_usd).toBeNull();
    expect(unmatched.model).toBe("low");
    expect(projectDescribe(one, { n: 3 }, PRICES).model).toBe("");
  });
});
