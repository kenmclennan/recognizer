import type { ConfigSchema } from "../../src/index.js";

const TOP_LEVEL = ["scanners", "sensors", "tests"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class FakeConfigSchema implements ConfigSchema {
  readonly sensorNames: readonly string[] = ["structure", "crap", "mutation"];
  readonly checked: unknown[] = [];
  refusal: string[] | null = null;

  check(document: unknown): string[] | null {
    this.checked.push(document);

    if (this.refusal !== null) {
      return this.refusal;
    }

    if (!isRecord(document)) {
      return ["config must be object"];
    }

    const other = Object.keys(document).find((key) => !TOP_LEVEL.includes(key));

    return other === undefined
      ? null
      : [`config must NOT have additional properties (${other})`];
  }
}
