import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type FindingEntry, FindingSentence } from "@recognizer/core";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { manifest } from "../src/manifest.js";
import { declaredSentenceOf } from "../src/sentences.js";
import { ensureBuilt, HAS_UV, REPO, scanned, sense, world } from "./helpers.js";

function entry(kind: string): FindingEntry {
  return (manifest().findings as FindingEntry[]).find(
    (candidate) => candidate.kind === kind,
  ) as FindingEntry;
}

function render(kind: string, evidence: Record<string, unknown>) {
  return new FindingSentence(entry(kind)).render({
    kind,
    summary: "the summary",
    evidence,
  } as never);
}

type Literal = Record<string, unknown>;

function wire(over: Literal) {
  return {
    id: "x",
    kind: "cycle",
    severity: "warning",
    principle: "p",
    summary: "the summary",
    evidence: { modules: [] },
    ...over,
  };
}

function pinned(over: Literal) {
  const record = wire(over);

  return new FindingSentence(entry(record.kind as string)).render(
    record as never,
  );
}

const HINT_TAIL =
  "; a library can list its public API in warnings.orphan.entry_points";

function unusedOf(members: { name: string; test_files?: string[] }[]) {
  return {
    kind: "unused_exports",
    evidence: {
      modules: ["x/plan.py"],
      members: members.map((member) => ({ module: "x/plan.py", ...member })),
    },
  };
}

function orphanOf(module: string, importers: Literal[]) {
  return {
    kind: "orphan",
    evidence: {
      modules: [module],
      ...(importers.length > 0 ? { test_importers: importers } : {}),
    },
  };
}

function testFiles(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    file: `t/t${i}.kt`,
    names: [],
  }));
}

function violationOf(rule: Literal) {
  return {
    kind: "rule-violation",
    evidence: {
      modules: ["x/a.py"],
      edges: [{ from: "x/a.py", to: "y/b.py", kind: "depends", rules: [rule] }],
    },
  };
}

function severalOf(kinds: string[], rule: Literal) {
  return {
    kind: "rule-violation",
    evidence: {
      modules: ["config/Application.kt"],
      edges: kinds.map((kind, index) => ({
        from: "config/Application.kt",
        to: `adapter/Port${index}.kt`,
        kind,
        lines: [index + 1],
        rules: [rule],
      })),
    },
  };
}

function member(name: string, module: string, lines?: [number, number]) {
  return {
    module,
    name,
    file: module,
    ...(lines === undefined ? {} : { lines }),
  };
}

function familyOf(members: Literal[]) {
  return { kind: "duplication", evidence: { modules: [], members } };
}

function measuredOf(kind: string, name: string, measures: Literal) {
  return {
    kind,
    evidence: {
      modules: ["lib/store.py"],
      members: [
        { module: "lib/store.py", name, file: "lib/store.py", lines: [1, 24] },
      ],
      measures,
    },
  };
}

const USES = {
  type: "uses",
  from_component: "config",
  to_component: "adapter",
};
const FORBID_Y = { type: "forbid", pattern: "y/**" };
const LEVEL = { type: "level", from_level: "domain", to_level: "adapters" };

type Check = [Literal, string] | [Literal, string, "contains"];

const CORE_PINNED: [string, Check[]][] = [
  [
    "names the one marked name in the singular",
    [
      [
        unusedOf([{ name: "a", test_files: ["t/test_a.py"] }, { name: "b" }]),
        `plan.py exports 2 names no other file imports: a, b. Only tests import a: if nothing outside the repository uses it, delete it with its tests${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "names several marked names in the plural",
    [
      [
        unusedOf([
          { name: "a", test_files: ["t/test_a.py"] },
          { name: "b", test_files: ["t/test_a.py"] },
        ]),
        `plan.py exports 2 names no other file imports: a, b. Only tests import a, b: if nothing outside the repository uses them, delete them with their tests${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "leaves an unmarked sentence unchanged",
    [
      [
        unusedOf([{ name: "a" }]),
        "plan.py exports 1 name no other file imports: a.",
      ],
    ],
  ],
  [
    "says nothing imports a file no test imports",
    [
      [
        orphanOf("app/fake.py", []),
        `fake.py is imported by nothing and is not an entry point${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "says one test file imports it, singular",
    [
      [
        orphanOf("app/fake.py", [{ file: "tests/test_a.py", names: [] }]),
        `fake.py is imported only by 1 test file and is not an entry point; if it only supports tests, move it next to it${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "counts several test files",
    [
      [
        orphanOf("app/fake.py", [
          { file: "tests/test_a.py", names: [] },
          { file: "tests/test_b.py", names: ["X"] },
          { file: "tests/test_c.py", names: [] },
        ]),
        `fake.py is imported only by 3 test files and is not an entry point; if it only supports tests, move it next to them${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "adds the hint to a Kotlin orphan",
    [
      [
        orphanOf("lib/Api.kt", []),
        `Api.kt is imported by nothing and is not an entry point${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "adds the hint to a Kotlin orphan only tests import",
    [
      [
        orphanOf("lib/Api.kt", testFiles(1)),
        `Api.kt is imported only by 1 test file and is not an entry point; if it only supports tests, move it next to it${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "adds the hint to a Python orphan",
    [
      [
        orphanOf("lib/api.py", []),
        `api.py is imported by nothing and is not an entry point${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "adds the hint to a C# orphan",
    [
      [
        orphanOf("lib/Api.cs", []),
        `Api.cs is imported by nothing and is not an entry point${HINT_TAIL}.`,
      ],
    ],
  ],
  [
    "names a three-module cycle",
    [
      [
        { evidence: { modules: ["x/a.py", "x/b.py", "x/c.py"] } },
        "a.py, b.py and c.py form a cycle of 3.",
      ],
    ],
  ],
  [
    "uses the singular for one exported name",
    [
      [
        unusedOf([{ name: "a" }]),
        "plan.py exports 1 name no other file imports: a.",
      ],
    ],
  ],
  [
    "lists several unused exports",
    [
      [
        unusedOf([{ name: "a" }, { name: "b" }, { name: "c" }]),
        "plan.py exports 3 names no other file imports: a, b, c.",
      ],
    ],
  ],
  [
    "drops the rule clause when an edge has no rule, and writes a foreign edge kind as is",
    [
      [
        {
          kind: "rule-violation",
          evidence: {
            modules: ["x/a.py"],
            edges: [{ from: "x/a.py", to: "y/b.py", kind: "calls" }],
          },
        },
        "a.py calls b.py, which the policy forbids.",
      ],
    ],
  ],
  [
    "reads uses and forbid rules",
    [
      [
        violationOf({
          type: "uses",
          from_component: "app",
          to_component: "db",
        }),
        "a.py imports b.py, which the policy forbids: app may not use db.",
      ],
      [
        violationOf(FORBID_Y),
        "a.py imports b.py, which the policy forbids: nothing may match y/**.",
      ],
    ],
  ],
  [
    "names the count and the target for several imports",
    [
      [
        severalOf(["depends", "depends"], USES),
        "Application.kt imports 2 files from adapter, which the policy forbids: config may not use adapter.",
      ],
      [
        severalOf(["depends", "depends", "depends"], LEVEL),
        "Application.kt imports 3 files from adapters, which the policy forbids: domain may not use adapters.",
      ],
      [
        severalOf(["depends", "depends"], FORBID_Y),
        "Application.kt imports 2 files, which the policy forbids: nothing may match y/**.",
      ],
    ],
  ],
  [
    "uses the shared kind as the verb unless it is depends or mixed",
    [
      [
        severalOf(["inherits", "inherits"], FORBID_Y),
        "inherits 2 files",
        "contains",
      ],
      [
        severalOf(["depends", "implements"], FORBID_Y),
        "imports 2 files",
        "contains",
      ],
    ],
  ],
  [
    "keeps the pair sentence",
    [
      [
        familyOf([
          member("a", "src/x.py", [1, 5]),
          member("b", "src/y.py", [1, 9]),
        ]),
        "a in x.py repeats the structure of b in y.py (9 lines).",
      ],
    ],
  ],
  [
    "names three members and the longest span",
    [
      [
        familyOf([
          member("a", "src/x.py", [1, 5]),
          member("b", "src/y.py", [1, 9]),
          member("c", "src/z.py", [1, 7]),
        ]),
        "3 functions repeat one structure: a in x.py, b in y.py and c in z.py (9 lines).",
      ],
    ],
  ],
  [
    "reads a family of one class as methods of that class",
    [
      [
        familyOf(
          ["C.a", "C.b", "C.c"].map((name, index) =>
            member(name, "src/x.py", [1, 4 + index]),
          ),
        ),
        "3 methods of C repeat one structure (6 lines).",
      ],
    ],
  ],
  [
    "keeps the names sentence for methods of two classes",
    [
      [
        familyOf([
          member("C.a", "src/x.py", [1, 5]),
          member("C.b", "src/x.py", [1, 5]),
          member("D.c", "src/x.py", [1, 5]),
        ]),
        "3 functions repeat one structure: C.a in x.py, C.b in x.py and D.c in x.py (5 lines).",
      ],
    ],
  ],
  [
    "drops the tail when no member has lines",
    [
      [
        familyOf([
          member("a", "src/x.py"),
          member("b", "src/y.py"),
          member("c", "src/z.py"),
        ]),
        "3 functions repeat one structure: a in x.py, b in y.py and c in z.py.",
      ],
    ],
  ],
  [
    "counts one more member",
    [
      [
        familyOf([
          member("a", "src/x.py", [1, 5]),
          member("b", "src/y.py", [1, 5]),
          member("c", "src/z.py", [1, 5]),
          member("d", "src/w.py", [1, 5]),
        ]),
        "4 functions repeat one structure: a in x.py, b in y.py, c in z.py and 1 more (5 lines).",
      ],
    ],
  ],
  [
    "names three of 22 members and takes the span from a later one",
    [
      [
        familyOf(
          Array.from({ length: 22 }, (_, index) =>
            member(`m${index}`, `src/f${index}.py`, [1, index === 20 ? 30 : 5]),
          ),
        ),
        "22 functions repeat one structure: m0 in f0.py, m1 in f1.py, m2 in f2.py and 19 more (30 lines).",
      ],
    ],
  ],
  [
    "names the importing file and the owner count",
    [
      [
        {
          kind: "private_imports",
          evidence: {
            modules: ["app/store.py"],
            members: [
              { module: "lib/a.py", name: "_x" },
              { module: "lib/b.py", name: "_y" },
              { module: "lib/b.py", name: "_z" },
            ],
          },
        },
        "store.py imports 3 private names from 2 files.",
      ],
    ],
  ],
  [
    "names a body length when the record carries body_line",
    [
      [
        measuredOf("long_function", "getEnrollments", {
          lines: 16,
          limit: 30,
          body_line: 9,
        }),
        "getEnrollments has a 16-line body, over the limit of 30.",
      ],
    ],
  ],
  [
    "names the function, the length and the limit",
    [
      [
        measuredOf("long_function", "Store.save", { lines: 34, limit: 20 }),
        "Store.save is 34 lines, over the limit of 20.",
      ],
    ],
  ],
  [
    "states the tuned limit and no published figure",
    [
      [
        measuredOf("long_function", "Store.save", {
          lines: 34,
          limit: 30,
          published: 20,
        }),
        "Store.save is 34 lines, over the limit of 30.",
      ],
    ],
  ],
  [
    "names the function, the complexity and the limit",
    [
      [
        measuredOf("complexity", "price", { complexity: 13, limit: 10 }),
        "price has complexity 13, over the limit of 10.",
      ],
    ],
  ],
];

const level = { type: "level", from_level: "domain", to_level: "adapters" };

function edge(rules: unknown[], kind = "depends") {
  return { from: "a/x.ts", to: "b/y.ts", kind, rules };
}

describe("the declared finding sentences", () => {
  it("declared sentences render core's text", () => {
    const member = { module: "a.ts", name: "f" };

    expect(
      render("long_function", {
        members: [member],
        measures: { lines: 31, limit: 20 },
      }),
    ).toBe("f is 31 lines, over the limit of 20.");
    expect(
      render("long_function", {
        members: [member],
        measures: { lines: 31, limit: 20, body_line: 3 },
      }),
    ).toBe("f has a 31-line body, over the limit of 20.");
    expect(render("rule-violation", { edges: [edge([level])] })).toBe(
      "x.ts imports y.ts, which the policy forbids: domain may not use adapters.",
    );
    expect(
      render("rule-violation", {
        edges: [edge([{ type: "forbid", pattern: "a/**" }], "extends")],
      }),
    ).toBe(
      "x.ts extends y.ts, which the policy forbids: nothing may match a/**.",
    );
    expect(render("cycle", { modules: ["p/a.ts", "p/b.ts"] })).toBe(
      "a.ts and b.ts import each other.",
    );
    expect(render("orphan", { modules: ["p/a.ts"] })).toBe(
      "a.ts is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
    );
  });

  it("every shape of the six kinds renders core's wording", () => {
    const hint =
      "a library can list its public API in warnings.orphan.entry_points.";
    const named = (name: string, module: string, more = {}) => ({
      name,
      module,
      ...more,
    });
    const edges = (kinds: (string | undefined)[], rules: unknown[]) =>
      kinds.map((kind, index) => ({
        from: `d/f${index}.ts`,
        to: `t${index}.ts`,
        ...(kind === undefined ? {} : { kind }),
        rules: index === 0 ? rules : [],
      }));
    const cases: [string, Record<string, unknown>, string][] = [
      [
        "cycle",
        { modules: ["p/a.ts", "p/b.ts"] },
        "a.ts and b.ts import each other.",
      ],
      [
        "cycle",
        { modules: ["a.ts", "b.ts", "c.ts"] },
        "a.ts, b.ts and c.ts form a cycle of 3.",
      ],
      [
        "orphan",
        {
          modules: ["o.ts"],
          test_importers: [{ file: "t.test.ts", names: ["o"] }],
        },
        `o.ts is imported only by 1 test file and is not an entry point; if it only supports tests, move it next to it; ${hint}`,
      ],
      [
        "orphan",
        {
          modules: ["o.ts"],
          test_importers: [{ file: "a.test.ts" }, { file: "b.test.ts" }],
        },
        `o.ts is imported only by 2 test files and is not an entry point; if it only supports tests, move it next to them; ${hint}`,
      ],
      [
        "orphan",
        { modules: ["o.ts"], test_importers: [] },
        `o.ts is imported by nothing and is not an entry point; ${hint}`,
      ],
      [
        "unused_exports",
        { modules: ["a.ts"], members: [named("f", "a.ts")] },
        "a.ts exports 1 name no other file imports: f.",
      ],
      [
        "unused_exports",
        {
          modules: ["a.ts"],
          members: [
            named("f", "a.ts", { test_files: ["t.test.ts"] }),
            named("g", "a.ts"),
          ],
        },
        `a.ts exports 2 names no other file imports: f, g. Only tests import f: if nothing outside the repository uses it, delete it with its tests; ${hint}`,
      ],
      [
        "unused_exports",
        {
          modules: ["a.ts"],
          members: [named("f", "a.ts", { test_files: [] })],
        },
        `a.ts exports 1 name no other file imports: f. Only tests import f: if nothing outside the repository uses it, delete it with its tests; ${hint}`,
      ],
      [
        "unused_exports",
        {
          modules: ["a.ts"],
          members: [
            named("f", "a.ts", { test_files: ["t.test.ts"] }),
            named("g", "a.ts", { test_files: ["t.test.ts"] }),
          ],
        },
        `a.ts exports 2 names no other file imports: f, g. Only tests import f, g: if nothing outside the repository uses them, delete them with their tests; ${hint}`,
      ],
      [
        "private_imports",
        {
          modules: ["s.py"],
          members: [named("_a", "x/a.ts"), named("_b", "x/b.ts")],
        },
        "s.py imports 2 private names from 2 files.",
      ],
      [
        "private_imports",
        { modules: ["s.py"], members: [named("_a", "x/a.ts")] },
        "s.py imports 1 private name from 1 file.",
      ],
      [
        "duplication",
        { members: [named("a", "x/x.ts"), named("b", "y/y.ts")] },
        "a in x.ts repeats the structure of b in y.ts.",
      ],
      [
        "duplication",
        {
          members: [
            named("a", "x/x.ts", { lines: [1, 10] }),
            named("b", "y/y.ts", { lines: [5, 9] }),
          ],
        },
        "a in x.ts repeats the structure of b in y.ts (10 lines).",
      ],
      [
        "duplication",
        {
          members: [
            named("C.m1", "x.ts", { file: "x.py", lines: [1, 13] }),
            named("C.m2", "x.ts", { file: "x.py", lines: [20, 25] }),
            named("C.m3", "x.ts", { file: "x.py" }),
          ],
        },
        "3 methods of C repeat one structure (13 lines).",
      ],
      [
        "duplication",
        {
          members: [
            named("C.m1", "x.ts", { file: "x.py", lines: [1, 13] }),
            named("C.m2", "x.ts", { file: "x.py" }),
            named("D.m3", "x.ts", { file: "x.py" }),
          ],
        },
        "3 functions repeat one structure: C.m1 in x.ts, C.m2 in x.ts and D.m3 in x.ts (13 lines).",
      ],
      [
        "duplication",
        {
          members: [named("f", "a.ts"), named("g", "b.ts"), named("h", "c.ts")],
        },
        "3 functions repeat one structure: f in a.ts, g in b.ts and h in c.ts.",
      ],
      [
        "duplication",
        {
          members: [
            named("f", "a.ts"),
            named("g", "b.ts"),
            named("h", "c.ts"),
            named("i", "d.ts"),
          ],
        },
        "4 functions repeat one structure: f in a.ts, g in b.ts, h in c.ts and 1 more.",
      ],
      [
        "duplication",
        {
          members: [
            named(".m1", "a.ts", { file: "x" }),
            named(".m2", "a.ts", { file: "x" }),
            named(".m3", "a.ts", { file: "x" }),
          ],
        },
        "3 functions repeat one structure: .m1 in a.ts, .m2 in a.ts and .m3 in a.ts.",
      ],
      [
        "rule-violation",
        { edges: edges([undefined, undefined, undefined], [level]) },
        "f0.ts imports 3 files from adapters, which the policy forbids: domain may not use adapters.",
      ],
      [
        "rule-violation",
        {
          edges: edges(
            ["extends", "extends"],
            [{ type: "forbid", pattern: "x/**" }],
          ),
        },
        "f0.ts extends 2 files, which the policy forbids: nothing may match x/**.",
      ],
      [
        "rule-violation",
        { edges: edges(["extends", "depends"], []) },
        "f0.ts imports 2 files, which the policy forbids.",
      ],
      [
        "rule-violation",
        { edges: edges(["extends", undefined], []) },
        "f0.ts imports 2 files, which the policy forbids.",
      ],
      [
        "rule-violation",
        {
          edges: edges(
            ["depends", "depends"],
            [{ type: "uses", from_component: "a", to_component: "b" }],
          ),
        },
        "f0.ts imports 2 files from b, which the policy forbids: a may not use b.",
      ],
      [
        "rule-violation",
        { edges: edges(["depends"], []) },
        "f0.ts imports t0.ts, which the policy forbids.",
      ],
    ];

    for (const [kind, evidence, want] of cases) {
      expect(
        render(kind, evidence),
        `${kind} ${JSON.stringify(evidence)}`,
      ).toBe(want);
    }

    for (const declared of manifest().findings as FindingEntry[]) {
      expect(JSON.stringify(declared.sentence)).not.toContain("{summary}");
    }
  });

  it("renders the wording core's sentence tests pinned", () => {
    expect(CORE_PINNED).toHaveLength(29);

    for (const [title, checks] of CORE_PINNED) {
      for (const [over, want, mode] of checks) {
        const got = pinned(over);

        if (mode === "contains") {
          expect(got, title).toContain(want);
        } else {
          expect(got, title).toBe(want);
        }
      }
    }
  });

  it("gives a kind the manifest does not declare its summary unchanged", () => {
    expect(
      declaredSentenceOf({
        kind: "mystery",
        summary: "s",
        evidence: { modules: [] },
      } as never),
    ).toBe("s");
    expect(
      declaredSentenceOf({
        kind: "cycle",
        summary: "s",
        evidence: { modules: ["p/a.ts", "p/b.ts"] },
      } as never),
    ).toBe("a.ts and b.ts import each other.");
  });
});

describe.skipIf(!HAS_UV)("the structural sensor's summaries", () => {
  beforeAll(ensureBuilt, scaledTimeout(120_000));

  it(
    "every summary on the parity fixture is the expected sentence",
    () => {
      const box = world();
      const plugin = sense(box, scanned(box));
      const want = JSON.parse(
        readFileSync(
          join(
            REPO,
            "fixtures/structure/plugin-parity-expected/sentences.json",
          ),
          "utf8",
        ),
      );
      const got = Object.fromEntries(
        (plugin.document?.findings ?? []).map((finding) => [
          finding.id,
          (finding as unknown as { summary: string }).summary,
        ]),
      );

      expect(got).toEqual(want);

      const kinds = new Set(
        (plugin.document?.findings ?? []).map((finding) => finding.kind),
      );

      expect(kinds.size).toBe(7);

      for (const finding of plugin.document?.findings ?? []) {
        expect(
          new FindingSentence(entry(finding.kind)).render(finding as never),
          finding.id,
        ).toBe((finding as unknown as { summary: string }).summary);
      }
    },
    scaledTimeout(120_000),
  );
});
