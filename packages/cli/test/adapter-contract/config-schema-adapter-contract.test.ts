import type { ConfigSchema } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FakeConfigSchema } from "../../../core/test/fakes/fake-config-schema.js";
import { ConfigSchemaAdapter } from "../../src/adapters/plugins/config-schema-adapter.js";

function answers(schema: ConfigSchema) {
  return {
    sensorNames: [...schema.sensorNames].sort(),
    empty: schema.check({}),
    scanners: schema.check({ scanners: { csharp: "csharp-alt" } }),
    bogus: schema.check({ bogus: 1 }),
  };
}

describe("ConfigSchema contract", () => {
  it("the fake answers as the adapter does", () => {
    const real = answers(new ConfigSchemaAdapter());
    const fake = answers(new FakeConfigSchema());

    expect(real.sensorNames.length).toBeGreaterThan(0);
    expect(real.empty).toBeNull();
    expect(real.scanners).toBeNull();
    expect(real.bogus).toEqual([
      "config must NOT have additional properties (bogus)",
    ]);
    expect(fake).toEqual(real);
  });
});
