import { describe, expect, it } from "vitest";
import {
  type ExpectedOverlay,
  InvalidOverlay,
  type MetricDeclaration,
  MetricRule,
  type Overlay,
  OverlayRules,
} from "../../src/index.js";

const COMMIT = "a".repeat(40);

const METRIC: MetricDeclaration = {
  name: "m",
  type: "ratio",
  granularity: "module",
  bad: "low",
};

const OTHER: MetricDeclaration = {
  name: "n",
  type: "count",
  granularity: "member",
  bad: "high",
};

function overlay(patch: Partial<Overlay> = {}): Overlay {
  return {
    overlay_version: 2,
    commit: COMMIT,
    modified: false,
    producer: { name: "p", version: "1" },
    metrics: [METRIC],
    values: { m: { "a.py": 0.5 } },
    ...patch,
  };
}

function expected(patch: Partial<ExpectedOverlay> = {}): ExpectedOverlay {
  return { commit: COMMIT, modified: false, metrics: [METRIC], ...patch };
}

describe("MetricRule.valueProblem", () => {
  it("accepts_booleans_and_refuses_other_values_for_a_boolean_metric", () => {
    expect(
      new MetricRule({ type: "boolean", granularity: "module" }).valueProblem(
        true,
      ),
    ).toBeNull();
    expect(
      new MetricRule({ type: "boolean", granularity: "module" }).valueProblem(
        false,
      ),
    ).toBeNull();
    expect(
      new MetricRule({ type: "boolean", granularity: "module" }).valueProblem(
        1,
      ),
    ).toBe("is not a boolean");
    expect(
      new MetricRule({ type: "boolean", granularity: "module" }).valueProblem(
        "1",
      ),
    ).toBe("is not a boolean");
  });

  it("accepts_the_ratio_boundaries_and_refuses_values_outside_them", () => {
    expect(
      new MetricRule({ type: "ratio", granularity: "module" }).valueProblem(0),
    ).toBeNull();
    expect(
      new MetricRule({ type: "ratio", granularity: "module" }).valueProblem(1),
    ).toBeNull();
    expect(
      new MetricRule({ type: "ratio", granularity: "module" }).valueProblem(
        1.5,
      ),
    ).toBe("is outside 0 to 1");
    expect(
      new MetricRule({ type: "ratio", granularity: "module" }).valueProblem(
        -0.1,
      ),
    ).toBe("is outside 0 to 1");
    expect(
      new MetricRule({ type: "ratio", granularity: "module" }).valueProblem(
        1.0000001,
      ),
    ).toBe("is outside 0 to 1");
  });

  it("accepts_non_negative_integers_for_a_count_metric_and_refuses_others", () => {
    expect(
      new MetricRule({ type: "count", granularity: "module" }).valueProblem(0),
    ).toBeNull();
    expect(
      new MetricRule({ type: "count", granularity: "module" }).valueProblem(3),
    ).toBeNull();
    expect(
      new MetricRule({ type: "count", granularity: "module" }).valueProblem(
        1.5,
      ),
    ).toBe("is not a non-negative integer");
    expect(
      new MetricRule({ type: "count", granularity: "module" }).valueProblem(-1),
    ).toBe("is not a non-negative integer");
  });

  it("accepts_any_finite_number_for_a_number_metric", () => {
    expect(
      new MetricRule({ type: "number", granularity: "module" }).valueProblem(
        -2.5,
      ),
    ).toBeNull();
  });

  it.each(["number", "ratio", "count"] as const)(
    "refuses_non_finite_and_non_numeric_values_for_a_%s_metric",
    (type) => {
      for (const value of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1",
      ] as unknown[]) {
        expect(
          new MetricRule({ type: type, granularity: "module" }).valueProblem(
            value,
          ),
        ).toBe("is not a finite number");
      }
    },
  );
});

describe("OverlayRules folder granularity", () => {
  it("accepts folder ids and refuses a member id under a folder metric", () => {
    const folder: MetricDeclaration = {
      name: "f",
      type: "count",
      granularity: "folder",
      bad: "low",
    };
    const held = overlay({
      metrics: [folder],
      values: { f: { src: 1, ".": 2, "src/a.ts::f": 3 } },
    });
    const problem = new OverlayRules(expected({ metrics: [folder] })).problem(
      held,
    );

    expect(problem).toBe("overlay values f src/a.ts::f is not a folder id");
    expect(
      new MetricRule({ type: "number", granularity: "folder" }).idProblem(
        "src",
      ),
    ).toBeNull();
    expect(
      new MetricRule({ type: "number", granularity: "folder" }).idProblem("."),
    ).toBeNull();
    expect(
      new MetricRule({ type: "number", granularity: "member" }).idProblem(
        "src/a.ts::f",
      ),
    ).toBeNull();
  });
});

describe("OverlayRules declaration match", () => {
  it("accepts_a_declaration_whose_four_fields_match", () => {
    expect(
      new OverlayRules(expected({ metrics: [{ ...METRIC }] })).problem(
        overlay(),
      ),
    ).toBeNull();
  });

  it.each([
    ["name", { name: "x" }],
    ["type", { type: "count" }],
    ["granularity", { granularity: "member" }],
    ["bad", { bad: "high" }],
  ] as const)("refuses_a_declaration_whose_%s_differs", (_field, patch) => {
    expect(
      new OverlayRules(
        expected({ metrics: [{ ...METRIC, ...patch }] }),
      ).problem(overlay()),
    ).toBe("overlay metrics differ from the registered declarations");
  });
});

describe("OverlayRules.problem", () => {
  it("is_null_for_a_conforming_overlay_with_values", () => {
    const conforming = overlay();

    expect(Object.keys(conforming.values.m ?? {}).length).toBeGreaterThan(0);
    expect(new OverlayRules(expected()).problem(conforming)).toBeNull();
  });

  it("names_a_wrong_commit", () => {
    expect(new OverlayRules(expected()).problem(overlay({ commit: "b" }))).toBe(
      `overlay commit b is not the repository's ${COMMIT}`,
    );
  });

  it("names_a_wrong_modified_flag", () => {
    expect(
      new OverlayRules(expected()).problem(overlay({ modified: true })),
    ).toBe("overlay modified true is not the repository's false");
  });

  it("refuses_an_extra_declaration", () => {
    expect(
      new OverlayRules(expected()).problem(
        overlay({ metrics: [METRIC, OTHER] }),
      ),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("refuses_a_missing_declaration", () => {
    expect(
      new OverlayRules(expected({ metrics: [METRIC, OTHER] })).problem(
        overlay(),
      ),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("refuses_a_changed_declaration_type", () => {
    expect(
      new OverlayRules(expected()).problem(
        overlay({ metrics: [{ ...METRIC, type: "number" }] }),
      ),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("accepts_declarations_in_any_order", () => {
    expect(
      new OverlayRules(expected({ metrics: [METRIC, OTHER] })).problem(
        overlay({ metrics: [OTHER, METRIC] }),
      ),
    ).toBeNull();
  });

  it("accepts_a_declared_metric_with_no_values", () => {
    expect(
      new OverlayRules(expected()).problem(overlay({ values: {} })),
    ).toBeNull();
  });

  it("refuses_values_for_an_undeclared_metric", () => {
    expect(
      new OverlayRules(expected()).problem(
        overlay({ values: { z: { "a.py": 1 } } }),
      ),
    ).toBe("overlay values has undeclared metric z");
  });

  it("names_the_first_bad_id_among_good_ones", () => {
    const bad = overlay({
      values: { m: { "a.py": 0.5, "b.py": 1.5, "c.py": 2 } },
    });

    expect(new OverlayRules(expected()).problem(bad)).toBe(
      "overlay values m b.py is outside 0 to 1",
    );
    expect(
      new OverlayRules(expected()).problem(
        overlay({ values: { m: { "a.py": 0.5 } } }),
      ),
    ).toBeNull();
  });

  it("reports_the_commit_before_a_bad_value", () => {
    const both = overlay({ commit: "b", values: { m: { "a.py": 1.5 } } });

    expect(new OverlayRules(expected()).problem(both)).toBe(
      `overlay commit b is not the repository's ${COMMIT}`,
    );
  });
});

describe("OverlayRules.admit", () => {
  it("returns the same candidate when there is no problem", () => {
    const candidate = overlay();

    expect(new OverlayRules(expected()).admit(candidate)).toBe(candidate);
  });

  it.each([
    ["a commit mismatch", overlay({ commit: "b".repeat(40) }), expected()],
    ["a modified mismatch", overlay({ modified: true }), expected()],
    ["differing metrics", overlay(), expected({ metrics: [METRIC, OTHER] })],
    [
      "a bad value among a good one",
      overlay({
        metrics: [METRIC, OTHER],
        values: { m: { "a.py": 0.5 }, n: { "a.py": -1 } },
      }),
      expected({ metrics: [METRIC, OTHER] }),
    ],
  ])(
    "throws InvalidOverlay with the problem text for %s",
    (_, candidate, expectation) => {
      const problem = new OverlayRules(expectation).problem(candidate);

      expect(problem).toBeTruthy();

      let thrown: unknown;

      try {
        new OverlayRules(expectation).admit(candidate);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(InvalidOverlay);
      expect((thrown as Error).message).toBe(problem);
    },
  );
});
