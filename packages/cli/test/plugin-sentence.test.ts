import {
  type FindingEntry,
  FindingSentence,
  KindPattern,
  type Sentence,
  type SentenceRecord,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";

const ENTRY: FindingEntry = {
  kind: "thresholds.<metric>",
  group: { name: "n", means: "m", todo: "t" },
  help: "h",
  sentence: {
    requires: ["evidence.measures.value"],
    parts: [
      [{ text: "{metric} {evidence.measures.value|num}" }],
      [
        {
          when: [{ has: "evidence.measures.published" }],
          text: " published {evidence.measures.published|percent}%",
        },
      ],
      [
        {
          when: [{ path: "kind", is: "thresholds.x" }],
          text: " {evidence.name|short} {evidence.count|plural:item:items}",
        },
      ],
    ],
  },
};

function record(kind: string, evidence: Record<string, unknown>) {
  return { kind, summary: "the summary", evidence };
}

describe("KindPattern.match", () => {
  it("binds a placeholder segment and rejects a different shape", () => {
    expect(
      new KindPattern("thresholds.<metric>").match("thresholds.churn"),
    ).toEqual({
      metric: "churn",
    });
    expect(new KindPattern("crap").match("crap")).toEqual({});
    expect(new KindPattern("crap").match("mutation")).toBeNull();
    expect(
      new KindPattern("thresholds.<metric>").match("thresholds"),
    ).toBeNull();
  });
});

type Variant = Sentence["parts"][number][number];

const renderEntry = (entry: FindingEntry, record: SentenceRecord) =>
  new FindingSentence(entry).render(record);
const problemsOf = (sentence: Sentence, protocol?: number) =>
  new FindingSentence({ kind: "k", sentence }).problems(protocol);

describe("FindingSentence.render", () => {
  it("fills slots, the placeholder and each format", () => {
    const text = renderEntry(
      ENTRY,
      record("thresholds.x", {
        measures: { value: 3.456, published: 0.6 },
        name: "a/b/c.py",
        count: 1,
      }),
    );

    expect(text).toBe("x 3.46 published 60% c.py item");
  });

  it("uses the many form of plural and rounds whole", () => {
    const text = renderEntry(
      {
        ...ENTRY,
        sentence: {
          requires: [],
          parts: [[{ text: "{evidence.count|plural:a:b} {evidence.n|whole}" }]],
        },
      },
      record("thresholds.x", { count: 2, n: 2.5 }),
    );

    expect(text).toBe("b 3");
  });

  const entryOf = (...parts: Variant[][]): FindingEntry => ({
    ...ENTRY,
    kind: "k",
    sentence: { requires: [], parts },
  });
  const rendered = (parts: Variant[][], evidence: Record<string, unknown>) =>
    renderEntry(entryOf(...parts), {
      ...record("k", {}),
      ...evidence,
    } as never);

  it("renders each new format", () => {
    const evidence = {
      members: [
        { name: "C.a", module: "x/one.ts", lines: [1, 10] },
        { name: "C.b", module: "x/two.ts", lines: [5, 9] },
        { name: "C.a", module: "x/two.ts", lines: [3, 4] },
      ],
      pair: [2, 6],
    };
    const slot = (expression: string) =>
      rendered([[{ text: `{${expression}}` }]], evidence);

    expect(slot("members|count")).toBe("3");
    expect(slot("members.*.name|distinct")).toBe("2");
    expect(slot("members.*.lines|span|max")).toBe("10");
    expect(slot("pair|span")).toBe("5");
    expect(slot("members.*.name|join:, ")).toBe("C.a, C.b, C.a");
    expect(slot("members.*.name|join:, : and ")).toBe("C.a, C.b and C.a");
    expect(slot("members.*.module|short|join:/")).toBe("one.ts/two.ts/two.ts");
    expect(slot("members.0.name|before-last:.")).toBe("C");
    expect(slot("members|count|minus:1")).toBe("2");
    expect(slot("members|count|plural:one:many")).toBe("many");
  });

  it("chains formats left to right", () => {
    const parts = [[{ text: "{a|count|plural:x:y}" }]];

    expect(rendered(parts, { a: ["p"] })).toBe("x");
    expect(rendered(parts, { a: ["p", "q"] })).toBe("y");
  });

  describe("an absent slot", () => {
    const FORMAT_ROWS = [
      ["short", "a/b.ts"],
      ["num", 1.5],
      ["whole", 1.5],
      ["percent", 0.5],
      ["plural:a:b", 1],
      ["span", [1, 2]],
      ["before-last:.", "a.b"],
      ["count", ["x"]],
      ["distinct", ["x"]],
      ["max", [1, 2]],
      ["join:,", ["x", "y"]],
      ["minus:1", 3],
    ] as const;

    it.each(FORMAT_ROWS)(
      "renders the summary when a slot is absent, for the format %s",
      (format, value) => {
        const parts = [[{ text: `{missing|${format}}` }]];

        expect(rendered(parts, { missing: value })).not.toBe("the summary");
        expect(rendered(parts, {})).toBe("the summary");
      },
    );

    it("renders the summary for a plain absent slot, a null slot and an empty projection", () => {
      expect(rendered([[{ text: "{missing}" }]], {})).toBe("the summary");
      expect(rendered([[{ text: "{missing}" }]], { missing: null })).toBe(
        "the summary",
      );
      expect(rendered([[{ text: "{m.*.lines}" }]], { m: [{ a: 1 }, {}] })).toBe(
        "the summary",
      );
    });

    it("an absent step makes the rest of a chain absent", () => {
      const parts = [[{ text: "{missing|count|plural:x:y}" }]];

      expect(rendered(parts, {})).toBe("the summary");
      expect(rendered(parts, { missing: ["p"] })).toBe("x");
      expect(rendered(parts, { missing: ["p", "q"] })).toBe("y");
    });

    it("an unchosen variant's absent slot does not refuse the sentence", () => {
      const parts = [
        [{ when: [{ has: "flag" }], text: "{missing}" }, { text: "plain" }],
      ];

      expect(rendered(parts, {})).toBe("plain");
    });

    it("an absent slot in a later part refuses the whole sentence", () => {
      const parts = [
        [{ text: "{a}" }],
        [{ text: " {missing}" }],
        [{ text: " {a}" }],
      ];

      expect(rendered(parts, { a: "one" })).toBe("the summary");
      expect(rendered(parts, { a: "one", missing: "two" })).toBe("one two one");
    });

    it("an empty plain array is present", () => {
      expect(rendered([[{ text: "{a|count}" }]], { a: [] })).toBe("0");
      expect(rendered([[{ text: "[{a|join:,}]" }]], { a: [] })).toBe("[]");
      expect(
        rendered([[{ text: "{m.*.lines|count}" }]], { m: [{ a: 1 }] }),
      ).toBe("the summary");
    });

    it("an old format in a condition on an absent value is false", () => {
      const parts = [
        [
          { when: [{ has: "missing|plural:a:b" }], text: "chosen" },
          { text: "fallback" },
        ],
      ];

      expect(rendered(parts, {})).toBe("fallback");
      expect(rendered(parts, { missing: 1 })).toBe("chosen");
    });
  });

  describe("a present value that is not a finite number", () => {
    const one = (expression: string, a: unknown) =>
      rendered([[{ text: `{${expression}}` }]], { a });

    it.each(["num", "whole", "percent", "minus:1", "max"])(
      "renders the summary for a non-numeric value, for the format %s",
      (format) => {
        expect(one(`a|${format}`, 1.5)).not.toBe("the summary");

        for (const bad of ["abc", "Infinity", {}]) {
          const text = one(`a|${format}`, bad);

          expect(text).toBe("the summary");
          expect(text).not.toContain("NaN");
          expect(text).not.toContain("Infinity");
        }
      },
    );

    it("a result that overflows is absent", () => {
      expect(one("a|num", 1e308)).toBe("the summary");
      expect(one("a|percent", 1e308)).toBe("the summary");
      expect(one("a|whole", 1e308)).toBe("1e+308");
    });

    it("a non-numeric element makes the whole list absent", () => {
      expect(one("a|num", [1, "x"])).toBe("the summary");
      expect(one("a|num", [1, 2])).toBe("1,2");
      expect(one("a|max", [1, "x"])).toBe("the summary");
      expect(one("a|max", [1, "2"])).toBe("2");
    });

    it("max over an empty plain array is absent", () => {
      expect(one("a|max", [])).toBe("the summary");
      expect(one("a|max", [0])).toBe("0");
      expect(one("a|max", [-1])).toBe("-1");
    });

    it("a chain stays absent after a non-number", () => {
      expect(one("a|minus:1|plural:x:y", "abc")).toBe("the summary");
      expect(one("a|minus:1|plural:x:y", 3)).toBe("y");
    });

    it("a numeric string still renders", () => {
      expect(one("a|num", "2.5")).toBe("2.5");
      expect(one("a|whole", "2.5")).toBe("3");
    });

    it("a number format in a condition on a non-number is false", () => {
      const parts = (has: string) => [
        [{ when: [{ has }], text: "chosen" }, { text: "fallback" }],
      ];

      expect(rendered(parts("a|num"), { a: "abc" })).toBe("fallback");
      expect(rendered(parts("a|num"), { a: 1 })).toBe("chosen");
      expect(rendered(parts("a|max"), { a: [] })).toBe("fallback");
    });
  });

  it("a wildcard path skips elements without the field", () => {
    const evidence = { m: [{ lines: [1, 2] }, {}, { lines: [3, 9] }] };

    expect(rendered([[{ text: "{m.*.lines|count}" }]], evidence)).toBe("2");
    expect(rendered([[{ text: "{m.*.lines|span|max}" }]], evidence)).toBe("7");
  });

  it("a ?field segment keeps only elements that have the field, an empty array included", () => {
    const evidence = {
      m: [
        { name: "a", test_files: ["t"] },
        { name: "b" },
        { name: "c", test_files: [] },
      ],
    };

    expect(
      rendered([[{ text: "{m.?test_files.name|join:,}" }]], evidence),
    ).toBe("a,c");
    expect(rendered([[{ text: "{m.?test_files|count}" }]], evidence)).toBe("2");
  });

  it("an empty projection is absent", () => {
    const parts = [
      [{ when: [{ has: "m.*.lines" }], text: "has" }, { text: "none" }],
    ];

    expect(rendered(parts, { m: [{ name: "a" }] })).toBe("none");
    expect(rendered(parts, { m: [] })).toBe("none");
    expect(rendered(parts, { m: [{ lines: [1, 2] }] })).toBe("has");
  });

  it("a condition compares an expression with a number", () => {
    const parts = [
      [
        {
          when: [{ left: "m|count", op: "eq" as const, value: 3 }],
          text: "three",
        },
        { text: "other" },
      ],
    ];

    expect(rendered(parts, { m: [1, 2, 3] })).toBe("three");
    expect(rendered(parts, { m: [1, 2, 3, 4] })).toBe("other");
  });

  it("before-last is absent without a separator or with nothing before it", () => {
    const parts = [
      [
        { when: [{ has: "n|before-last:." }], text: "{n|before-last:.}" },
        { text: "-" },
      ],
    ];

    expect(rendered(parts, { n: "f" })).toBe("-");
    expect(rendered(parts, { n: ".m" })).toBe("-");
    expect(rendered(parts, { n: "C.m" })).toBe("C");
  });

  it("falls back to the summary when a required path is absent or the kind does not match", () => {
    expect(renderEntry(ENTRY, record("thresholds.x", {}))).toBe("the summary");
    expect(
      renderEntry(ENTRY, record("other", { measures: { value: 1 } })),
    ).toBe("the summary");
  });

  it("chooses the first variant whose conditions hold, and a left op right comparison", () => {
    const entry: FindingEntry = {
      ...ENTRY,
      sentence: {
        requires: [],
        parts: [
          [
            { when: [{ left: "a", op: "gt", right: "b" }], text: "over" },
            { when: [{ left: "a", op: "lt", right: "b" }], text: "under" },
            { when: [{ left: "a", op: "eq", right: "b" }], text: "at" },
            { text: "unknown" },
          ],
        ],
      },
    };
    const compared = (a: number, b: number) => ({
      ...record("thresholds.x", {}),
      a,
      b,
    });

    expect(renderEntry(entry, compared(2, 1))).toBe("over");
    expect(renderEntry(entry, compared(1, 2))).toBe("under");
    expect(renderEntry(entry, compared(1, 1))).toBe("at");
    expect(renderEntry(entry, record("thresholds.x", {}))).toBe("unknown");
  });
});

describe("FindingSentence.problems", () => {
  const sentence = (text: string, path = "a.b"): Sentence => ({
    requires: [path],
    parts: [[{ text }]],
  });

  it("accepts the five formats and dotted paths", () => {
    expect(
      problemsOf(
        sentence(
          "{a|short} {a|num} {a|whole} {a|percent} {a|plural:x:y} {a.0.b}",
        ),
      ),
    ).toEqual([]);
  });

  it("names a format outside the five and a path that is not dotted", () => {
    expect(problemsOf(sentence("{a|bold}"))).toEqual([
      "slot {a|bold} has the unknown format bold",
    ]);
    expect(problemsOf(sentence("x", "a..b"))).toEqual([
      "a..b is not a dotted path",
    ]);
  });

  it("accepts every new format and both segment forms", () => {
    expect(
      problemsOf(
        sentence(
          "{a.*.b|span|max} {a.?c.d|join:, : and } {a|count|minus:3} {a|distinct} {a.0.n|before-last:.}",
        ),
      ),
    ).toEqual([]);
  });

  it("names an unknown format inside a chain", () => {
    expect(problemsOf(sentence("{a|count|bold}"))).toEqual([
      "slot {a|count|bold} has the unknown format bold",
    ]);
  });

  it("refuses a bad argument", () => {
    expect(problemsOf(sentence("{a|minus:x}"))).toHaveLength(1);
    expect(problemsOf(sentence("{a|before-last:}"))).toHaveLength(1);
  });

  it("reports new vocabulary under protocol 4", () => {
    const valueCondition: Sentence = {
      requires: [],
      parts: [[{ when: [{ left: "a", op: "eq", value: 1 }], text: "x" }]],
    };

    for (const candidate of [
      sentence("{a.*.b}"),
      sentence("{a.?b.c}"),
      sentence("{a|count}"),
      sentence("{a|short|short}"),
      valueCondition,
    ]) {
      const problems = problemsOf(candidate, 4);

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("which needs protocol 5");
      expect(problemsOf(candidate, 5)).toEqual([]);
      expect(problemsOf(candidate)).toEqual([]);
    }
  });

  it("existing old-vocabulary sentences have no problem at protocol 4", () => {
    expect(
      problemsOf(
        sentence(
          "{a|short} {a|num} {a|whole} {a|percent} {a|plural:x:y} {a.0.b}",
        ),
        4,
      ),
    ).toEqual([]);
  });
});
