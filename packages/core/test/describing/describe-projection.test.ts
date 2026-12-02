import { describe, expect, it } from "vitest";
import {
  DescribePrices,
  FIXED_INPUT_TOKENS,
  OUTPUT_TOKENS_PER_MODULE,
} from "../../src/index.js";
import { PRICES } from "../fakes/prices.js";

function request(characters: number): string {
  return "x".repeat(characters - 2);
}

describe("DescribePrices.project", () => {
  it("sums request tokens plus the fixed part and prices them at haiku", () => {
    const projection = new DescribePrices(PRICES).project(
      [request(3000), request(600)],
      { model: "haiku" },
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
    const expected = new DescribePrices(PRICES).project(one, {
      model: "sonnet",
    }).cost_usd;

    expect(expected).not.toBeNull();
    expect(
      new DescribePrices(PRICES).project(one, { model: "claude-sonnet-5-5" })
        .cost_usd,
    ).toBe(expected);
    expect(
      new DescribePrices(PRICES).project(one, { model: "Sonnet" }).cost_usd,
    ).toBe(expected);
    expect(
      new DescribePrices(PRICES).project(one, { model: "claude-haiku-5-5" })
        .cost_usd,
    ).toBe(
      new DescribePrices(PRICES).project(one, { model: "haiku" }).cost_usd,
    );
  });

  it("gives a null cost for a model in no family", () => {
    expect(
      new DescribePrices(PRICES).project([request(300)], { model: "mystery" })
        .cost_usd,
    ).toBeNull();
    expect(
      new DescribePrices(PRICES).project([request(300)], { model: "haikuz" })
        .cost_usd,
    ).toBeNull();
  });

  it("prices from the table it is handed and gives null for an unlisted model or no table", () => {
    const alpha = { alpha: { input: 1, output: 2 } };
    const one = [request(3000)];

    expect(
      new DescribePrices(alpha).project(one, { model: "alpha-1" }).cost_usd,
    ).not.toBeNull();
    expect(
      new DescribePrices(alpha).project(one, { model: "alpha" }).cost_usd,
    ).not.toBeNull();
    expect(
      new DescribePrices(alpha).project(one, { model: "beta" }).cost_usd,
    ).toBeNull();
    expect(
      new DescribePrices(undefined).project(one, { model: "alpha" }).cost_usd,
    ).toBeNull();
    expect(
      new DescribePrices(alpha).project(one, { model: "haiku" }).cost_usd,
    ).toBeNull();
  });

  it("projects nothing for no requests", () => {
    expect(new DescribePrices(PRICES).project([], { model: "haiku" })).toEqual({
      modules: 0,
      model: "haiku",
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: 0,
    });
  });

  it("prices from the first value that names a family", () => {
    const one = [request(300)];
    const projection = new DescribePrices(PRICES).project(one, {
      effort: "low",
      model: "claude-sonnet-4",
    });

    expect(projection.cost_usd).toBe(
      new DescribePrices(PRICES).project(one, { model: "sonnet" }).cost_usd,
    );
    expect(projection.model).toBe("claude-sonnet-4");

    const unmatched = new DescribePrices(PRICES).project(one, {
      effort: "low",
      n: 3,
    });

    expect(unmatched.cost_usd).toBeNull();
    expect(unmatched.model).toBe("low");
    expect(new DescribePrices(PRICES).project(one, { n: 3 }).model).toBe("");
  });
});
