import { describe, expect, it } from "vitest";
import { describingValuesFrom, machineSetting } from "../../src/index.js";

const batch = machineSetting("describing.batch_size");
const model = { key: "model", scope: "machine", default: "quill" };

describe("describingValuesFrom", () => {
  it("never puts a stored core key in the values", () => {
    const { values } = describingValuesFrom(
      { batch_size: 3, confirm_above_usd: 5 },
      [model],
    );

    expect(values).toEqual({ model: "quill" });
  });

  it("adds a stored scalar extra key", () => {
    expect(describingValuesFrom({ effort: "low" }, [model]).values).toEqual({
      model: "quill",
      effort: "low",
    });
  });

  it("ignores a stored extra that is not a scalar", () => {
    expect(
      describingValuesFrom({ effort: { deep: 1 }, list: [1] }, [model]).values,
    ).toEqual({ model: "quill" });
  });

  it("fills a missing stored key from the published default", () => {
    expect(describingValuesFrom({}, [model]).values.model).toBe("quill");
    expect(describingValuesFrom({ model: "opus" }, [model]).values.model).toBe(
      "opus",
    );
  });

  it("takes the concurrent runs from the stored batch size and defaults it", () => {
    expect(describingValuesFrom({ batch_size: 7 }, []).concurrentRuns).toBe(7);
    expect(describingValuesFrom({}, []).concurrentRuns).toBe(batch.default);
  });
});
