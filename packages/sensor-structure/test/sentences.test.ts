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

  it("fallback shapes render the summary", () => {
    expect(render("cycle", { modules: ["p/a.ts", "p/b.ts", "p/c.ts"] })).toBe(
      "the summary",
    );
    expect(
      render("rule-violation", {
        edges: [edge([level]), edge([level]), edge([level])],
      }),
    ).toBe("the summary");
    expect(
      render("orphan", {
        modules: ["p/a.ts"],
        test_importers: [{ file: "t.test.ts", names: ["a"] }],
      }),
    ).toBe("the summary");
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

      const full = new Set([
        "rule-violation",
        "cycle",
        "orphan",
        "long_function",
        "complexity",
      ]);

      for (const finding of plugin.document?.findings ?? []) {
        if (full.has(finding.kind)) {
          expect(
            renderSentence(entry(finding.kind), finding as never),
            finding.id,
          ).toBe((finding as unknown as { summary: string }).summary);
        }
      }
    },
    scaledTimeout(120_000),
  );
});
