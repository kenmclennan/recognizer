import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type FindingEntry, renderSentence } from "@recognizer/core";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { manifest } from "../src/manifest.js";
import { ensureBuilt, HAS_UV, REPO, scanned, sense, world } from "./helpers.js";

function entry(kind: string): FindingEntry {
  return (manifest().findings as FindingEntry[]).find(
    (candidate) => candidate.kind === kind,
  ) as FindingEntry;
}

function render(kind: string, evidence: Record<string, unknown>) {
  return renderSentence(entry(kind), {
    kind,
    summary: "the summary",
    evidence,
  } as never);
}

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
          renderSentence(entry(finding.kind), finding as never),
          finding.id,
        ).toBe((finding as unknown as { summary: string }).summary);
      }
    },
    scaledTimeout(120_000),
  );
});
