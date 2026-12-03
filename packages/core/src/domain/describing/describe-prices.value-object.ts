import type { DescribeProjection } from "../run/scan-event.event.js";

export const FIXED_INPUT_TOKENS = 900;
export const OUTPUT_TOKENS_PER_MODULE = 80;
export const CHARACTERS_PER_TOKEN = 3;

export type Prices = Record<string, { input: number; output: number }>;

export class DescribePrices {
  constructor(private readonly table: Prices | undefined) {}

  priceFor(model: string): { input: number; output: number } | null {
    const table = this.table ?? {};
    const family = Object.keys(table).find((name) =>
      new RegExp(
        `(^|[^A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`,
        "i",
      ).test(model),
    );

    return family === undefined
      ? null
      : (table[family] as { input: number; output: number });
  }

  project(
    requests: unknown[],
    values: Readonly<Record<string, string | number | boolean>>,
  ): DescribeProjection {
    const inputTokens = requests.reduce<number>(
      (total, request) =>
        total +
        Math.ceil(JSON.stringify(request).length / CHARACTERS_PER_TOKEN) +
        FIXED_INPUT_TOKENS,
      0,
    );
    const outputTokens = OUTPUT_TOKENS_PER_MODULE * requests.length;
    const strings = Object.values(values).filter(
      (value): value is string => typeof value === "string",
    );
    const matched = strings.find((value) => this.priceFor(value) !== null);
    const price = matched === undefined ? null : this.priceFor(matched);
    const model = matched ?? strings[0] ?? "";

    return {
      modules: requests.length,
      model,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_usd:
        price === null
          ? null
          : Math.round(
              ((inputTokens * price.input + outputTokens * price.output) /
                1e6) *
                1e4,
            ) / 1e4,
    };
  }
}
