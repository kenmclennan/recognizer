import { describe, expect, it } from "vitest";
import { edge, repositoryWith } from "../../core/test/fakes/dependency-of.js";
import { ModuleMeasures } from "../src/domain/measurement/structure/module-measures.value-object.js";

describe("module metrics beside a supertype edge", () => {
  it("dropping a depends edge beside a same-pair implements edge leaves fan-in, fan-out and instability unchanged", () => {
    const paths = ["impl.kt", "contract.kt"];
    const doubled = {
      metrics: new ModuleMeasures(
        repositoryWith(paths, [
          edge("impl.kt", "contract.kt", 2, "depends"),
          edge("impl.kt", "contract.kt", 2, "implements"),
        ]),
      ).metrics(),
    };
    const single = {
      metrics: new ModuleMeasures(
        repositoryWith(paths, [
          edge("impl.kt", "contract.kt", 2, "implements"),
        ]),
      ).metrics(),
    };
    const impl = doubled.metrics.find((m) => m.id === "impl.kt");

    expect(impl?.fan_out).toBe(1);
    expect(single.metrics.find((m) => m.id === "impl.kt")?.fan_out).toBe(1);
    expect(single.metrics).toEqual(doubled.metrics);
  });
});
