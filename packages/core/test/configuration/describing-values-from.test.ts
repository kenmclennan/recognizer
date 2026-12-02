import { describe, expect, it } from "vitest";
import { CoreSettings, StoredSection } from "../../src/index.js";

const batch = CoreSettings.machine().setting("describing.batch_size");
const model = { key: "model", scope: "machine", default: "quill" };

describe("describingValuesFrom", () => {
  it("never puts a stored core key in the values", () => {
    const { values } = StoredSection.of({
      batch_size: 3,
      confirm_above_usd: 5,
    }).describingValuesFrom([model]);

    expect(values).toEqual({ model: "quill" });
  });

  it("adds a stored scalar extra key", () => {
    expect(
      StoredSection.of({ effort: "low" }).describingValuesFrom([model]).values,
    ).toEqual({
      model: "quill",
      effort: "low",
    });
  });

  it("ignores a stored extra that is not a scalar", () => {
    expect(
      StoredSection.of({ effort: { deep: 1 }, list: [1] }).describingValuesFrom(
        [model],
      ).values,
    ).toEqual({ model: "quill" });
  });

  it("fills a missing stored key from the published default", () => {
    expect(
      StoredSection.of({}).describingValuesFrom([model]).values.model,
    ).toBe("quill");
    expect(
      StoredSection.of({ model: "opus" }).describingValuesFrom([model]).values
        .model,
    ).toBe("opus");
  });

  it("takes the concurrent runs from the stored batch size and defaults it", () => {
    expect(
      StoredSection.of({ batch_size: 7 }).describingValuesFrom([])
        .concurrentRuns,
    ).toBe(7);
    expect(StoredSection.of({}).describingValuesFrom([]).concurrentRuns).toBe(
      batch.default,
    );
  });
});
