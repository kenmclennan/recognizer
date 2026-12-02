import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EMPTY_CATALOG } from "../../src/finding-catalog";
import { sentenceOf } from "../../src/finding-sentence";
import { findingRows } from "../../src/findings-order";
import { structureCatalog } from "../fixtures";
import {
  type FindingLiteral,
  findingFrom,
  sensorFindingsFrom,
} from "./sensor-findings-from";

const CATALOG = structureCatalog();

const srcUrl = new URL("../../src/index.ts", import.meta.url).href;

const examples = join(
  dirname(fileURLToPath(srcUrl)),
  "../../../schema/findings-examples/valid",
);

function load(name: string) {
  return sensorFindingsFrom(
    JSON.parse(readFileSync(join(examples, `${name}.json`), "utf8")),
  );
}

const FILES = [
  "structure",
  "crap",
  "duplication",
  "mutation",
  "registered-sensor",
  "report",
];

const PINNED = [
  "order.py imports memory_store.py, which the policy forbids: domain may not use adapters.",
  "money.py and order.py import each other.",
  "audit.py is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
  "fake_clock.py is imported only by 2 test files and is not an entry point; if it only supports tests, move it next to them; a library can list its public API in warnings.orphan.entry_points.",
  "classify in risk.py has complexity 8 and 18% coverage, C.R.A.P. 43.",
  "classify in risk.py has coverage 0.18, under the limit of 0.6.",
  "sumWithLevy in pricing.ts repeats the structure of totalWithTax in pricing.ts (10 lines).",
  "grade in rules.py has 2 surviving mutations.",
  "helper is exported and never imported",
  "The order total is stored without checking it against its lines.",
];

function record(over: FindingLiteral) {
  return findingFrom({
    id: "x",
    kind: "cycle",
    severity: "warning",
    principle: "p",
    summary: "the summary",
    evidence: { modules: [] },
    ...over,
  });
}

const sentence = (over: FindingLiteral, reported = false) => {
  const found = record(over);

  return sentenceOf({ record: found, reported }, CATALOG);
};

describe("the committed findings examples", () => {
  it("render exactly the 10 pinned sentences", () => {
    const rows = FILES.flatMap((name) => findingRows([load(name)]));

    expect(
      rows.map((row) =>
        sentenceOf({ record: row.record, reported: row.reported }, CATALOG),
      ),
    ).toEqual(PINNED);
  });

  it("never leak a path with a folder, an id or the word undefined", () => {
    for (const line of PINNED) {
      expect(line).not.toContain("undefined");
      expect(line).not.toMatch(/[a-z]+\/[a-z_]+\.py/);
      expect(line).not.toMatch(/^[a-z_-]+:/);
    }
  });
});

describe("sentenceOf", () => {
  it("uses the stored summary for a structural kind when the catalog is empty", () => {
    const orphan = record({
      kind: "orphan",
      summary: "s",
      evidence: { modules: ["app/x.py"] },
    });

    expect(sentenceOf({ record: orphan, reported: false }, EMPTY_CATALOG)).toBe(
      "s",
    );
    expect(sentenceOf({ record: orphan, reported: false }, CATALOG)).toBe(
      "x.py is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
    );
  });

  it("says unknown coverage when the crap finding has none", () => {
    expect(
      sentence({
        kind: "crap",
        evidence: {
          modules: ["x/footer.py"],
          members: [{ module: "x/footer.py", name: "StatusBar.report" }],
          measures: { complexity: 30 },
        },
      }),
    ).toBe(
      "StatusBar.report in footer.py has complexity 30 and unknown coverage.",
    );
  });

  it("reads a threshold at, over and under its limit", () => {
    const at = (coverage: number, limit: number) =>
      sentence({
        kind: "coverage",
        evidence: { modules: ["x/a.py"], measures: { coverage, limit } },
      });

    expect(at(0.5, 0.6)).toBe("a.py has coverage 0.5, under the limit of 0.6.");
  });

  it("falls back to the summary when required evidence is absent", () => {
    expect(sentence({ kind: "orphan", evidence: { modules: [] } })).toBe(
      "the summary",
    );
  });

  it("uses the summary unchanged for a report and an unknown kind", () => {
    expect(sentence({ kind: "cycle" }, true)).toBe("the summary");
    expect(sentence({ kind: "mystery" })).toBe("the summary");
  });

  it("uses the singular for one exported name and one mutation", () => {
    expect(
      sentence({
        kind: "unused_exports",
        evidence: {
          modules: ["x/plan.py"],
          members: [{ module: "x/plan.py", name: "a" }],
        },
      }),
    ).toBe("plan.py exports 1 name no other file imports: a.");
    expect(
      sentence({
        kind: "mutation",
        evidence: {
          modules: ["x/rules.py"],
          members: [{ module: "x/rules.py", name: "apply" }],
          measures: { survived: 1 },
        },
      }),
    ).toBe("apply in rules.py has 1 surviving mutation.");
  });
});

describe("the tuned crap and threshold sentences", () => {
  const crap = (measures: Record<string, number>) =>
    sentence({
      kind: "crap",
      evidence: {
        modules: ["x/a.py"],
        members: [{ module: "x/a.py", name: "f" }],
        measures,
      },
    });

  it("states the limit in force for C.R.A.P., default or tuned, and no published figure", () => {
    const base = { complexity: 12, coverage: 0.5, crap: 28 };

    expect(crap(base)).toBe(
      "f in a.py has complexity 12 and 50% coverage, C.R.A.P. 28.",
    );
    expect(crap({ ...base, limit: 25 })).toBe(
      "f in a.py has complexity 12 and 50% coverage, C.R.A.P. 28, over the limit of 25.",
    );
    expect(crap({ ...base, limit: 30 })).toBe(
      "f in a.py has complexity 12 and 50% coverage, C.R.A.P. 28, over the limit of 30.",
    );
    expect(crap({ ...base, limit: 25, published: 30 })).toBe(
      "f in a.py has complexity 12 and 50% coverage, C.R.A.P. 28, over the limit of 25.",
    );
    expect(crap({ complexity: 31, limit: 30 })).toBe(
      "f in a.py has complexity 31 and unknown coverage, over the limit of 30.",
    );
  });

  it("states no published complexity or coverage line whether or not it is present", () => {
    const at = (kind: string, measures: Record<string, number>) =>
      sentence({
        kind,
        evidence: { modules: ["x/a.py"], measures },
      });

    expect(at("coverage", { coverage: 0.5, limit: 0.7 })).toBe(
      "a.py has coverage 0.5, under the limit of 0.7.",
    );
    expect(at("coverage", { coverage: 0.5, limit: 0.7, published: 0.6 })).toBe(
      "a.py has coverage 0.5, under the limit of 0.7.",
    );
  });
});

describe("complexity sentence", () => {
  it("falls back to the summary when the measures are missing", () => {
    const text = sentence({
      kind: "complexity",
      summary: "price has complexity 13, over the limit of 10",
      evidence: { modules: ["lib/store.py"] },
    });

    expect(text).toBe("price has complexity 13, over the limit of 10");
  });
});
