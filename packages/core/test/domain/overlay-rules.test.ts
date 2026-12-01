import { describe, expect, it } from "vitest";
import {
  type ExpectedOverlay,
  InvalidOverlay,
  type MetricDeclaration,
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

describe("OverlayRules.valueProblem", () => {
  it("accepts_booleans_and_refuses_other_values_for_a_boolean_metric", () => {
    expect(OverlayRules.valueProblem("boolean", true)).toBeNull();
    expect(OverlayRules.valueProblem("boolean", false)).toBeNull();
    expect(OverlayRules.valueProblem("boolean", 1)).toBe("is not a boolean");
    expect(OverlayRules.valueProblem("boolean", "1")).toBe("is not a boolean");
  });

  it("accepts_the_ratio_boundaries_and_refuses_values_outside_them", () => {
    expect(OverlayRules.valueProblem("ratio", 0)).toBeNull();
    expect(OverlayRules.valueProblem("ratio", 1)).toBeNull();
    expect(OverlayRules.valueProblem("ratio", 1.5)).toBe("is outside 0 to 1");
    expect(OverlayRules.valueProblem("ratio", -0.1)).toBe("is outside 0 to 1");
    expect(OverlayRules.valueProblem("ratio", 1.0000001)).toBe(
      "is outside 0 to 1",
    );
  });

  it("accepts_non_negative_integers_for_a_count_metric_and_refuses_others", () => {
    expect(OverlayRules.valueProblem("count", 0)).toBeNull();
    expect(OverlayRules.valueProblem("count", 3)).toBeNull();
    expect(OverlayRules.valueProblem("count", 1.5)).toBe(
      "is not a non-negative integer",
    );
    expect(OverlayRules.valueProblem("count", -1)).toBe(
      "is not a non-negative integer",
    );
  });

  it("accepts_any_finite_number_for_a_number_metric", () => {
    expect(OverlayRules.valueProblem("number", -2.5)).toBeNull();
  });

  it.each(["number", "ratio", "count"] as const)(
    "refuses_non_finite_and_non_numeric_values_for_a_%s_metric",
    (type) => {
      for (const value of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1",
      ] as unknown[]) {
        expect(OverlayRules.valueProblem(type, value)).toBe(
          "is not a finite number",
        );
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
    const problem = OverlayRules.problem(held, expected({ metrics: [folder] }));

    expect(problem).toBe("overlay values f src/a.ts::f is not a folder id");
    expect(OverlayRules.idProblem("folder", "src")).toBeNull();
    expect(OverlayRules.idProblem("folder", ".")).toBeNull();
    expect(OverlayRules.idProblem("member", "src/a.ts::f")).toBeNull();
  });
});

describe("OverlayRules.sameDeclaration", () => {
  it("is_true_when_all_four_fields_match", () => {
    expect(OverlayRules.sameDeclaration(METRIC, { ...METRIC })).toBe(true);
  });

  it.each([
    ["name", { name: "x" }],
    ["type", { type: "count" }],
    ["granularity", { granularity: "member" }],
    ["bad", { bad: "high" }],
  ] as const)("is_false_when_%s_differs", (_field, patch) => {
    expect(OverlayRules.sameDeclaration(METRIC, { ...METRIC, ...patch })).toBe(
      false,
    );
  });
});

describe("OverlayRules.problem", () => {
  it("is_null_for_a_conforming_overlay_with_values", () => {
    const conforming = overlay();

    expect(Object.keys(conforming.values.m ?? {}).length).toBeGreaterThan(0);
    expect(OverlayRules.problem(conforming, expected())).toBeNull();
  });

  it("names_a_wrong_commit", () => {
    expect(OverlayRules.problem(overlay({ commit: "b" }), expected())).toBe(
      `overlay commit b is not the repository's ${COMMIT}`,
    );
  });

  it("names_a_wrong_modified_flag", () => {
    expect(OverlayRules.problem(overlay({ modified: true }), expected())).toBe(
      "overlay modified true is not the repository's false",
    );
  });

  it("refuses_an_extra_declaration", () => {
    expect(
      OverlayRules.problem(overlay({ metrics: [METRIC, OTHER] }), expected()),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("refuses_a_missing_declaration", () => {
    expect(
      OverlayRules.problem(overlay(), expected({ metrics: [METRIC, OTHER] })),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("refuses_a_changed_declaration_type", () => {
    expect(
      OverlayRules.problem(
        overlay({ metrics: [{ ...METRIC, type: "number" }] }),
        expected(),
      ),
    ).toBe("overlay metrics differ from the registered declarations");
  });

  it("accepts_declarations_in_any_order", () => {
    expect(
      OverlayRules.problem(
        overlay({ metrics: [OTHER, METRIC] }),
        expected({ metrics: [METRIC, OTHER] }),
      ),
    ).toBeNull();
  });

  it("accepts_a_declared_metric_with_no_values", () => {
    expect(
      OverlayRules.problem(overlay({ values: {} }), expected()),
    ).toBeNull();
  });

  it("refuses_values_for_an_undeclared_metric", () => {
    expect(
      OverlayRules.problem(
        overlay({ values: { z: { "a.py": 1 } } }),
        expected(),
      ),
    ).toBe("overlay values has undeclared metric z");
  });

  it("names_the_first_bad_id_among_good_ones", () => {
    const bad = overlay({
      values: { m: { "a.py": 0.5, "b.py": 1.5, "c.py": 2 } },
    });

    expect(OverlayRules.problem(bad, expected())).toBe(
      "overlay values m b.py is outside 0 to 1",
    );
    expect(
      OverlayRules.problem(
        overlay({ values: { m: { "a.py": 0.5 } } }),
        expected(),
      ),
    ).toBeNull();
  });

  it("reports_the_commit_before_a_bad_value", () => {
    const both = overlay({ commit: "b", values: { m: { "a.py": 1.5 } } });

    expect(OverlayRules.problem(both, expected())).toBe(
      `overlay commit b is not the repository's ${COMMIT}`,
    );
  });
});

describe("OverlayRules.admit", () => {
  it("returns the same candidate when there is no problem", () => {
    const candidate = overlay();

    expect(OverlayRules.admit(candidate, expected())).toBe(candidate);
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
      const problem = OverlayRules.problem(candidate, expectation);

      expect(problem).toBeTruthy();

      let thrown: unknown;

      try {
        OverlayRules.admit(candidate, expectation);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(InvalidOverlay);
      expect((thrown as Error).message).toBe(problem);
    },
  );
});
