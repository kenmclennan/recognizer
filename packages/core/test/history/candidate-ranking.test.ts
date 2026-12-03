import { describe, expect, it } from "vitest";
import {
  Baseline,
  type BaselineEntry,
  type BaselineFlags,
  BaselineReport,
  Candidate,
  Finding,
  InvalidRequest,
  Ranked,
  RepositoryRoot,
  Violation,
} from "../../src/index.js";
import { FakeBaselineRepository } from "../fakes/fake-baseline-repository.js";
import { RepositoryFixtures } from "../support/repository-fixtures.js";

const ROOT = "/r";
const PATH = FakeBaselineRepository.locationOf(ROOT);
const settleBaseline = (
  baselines: FakeBaselineRepository,
  flags: BaselineFlags,
  root: string,
  candidates: Candidate[],
  hidden?: Set<string>,
) => {
  const at = RepositoryRoot.of(root);
  const settled = baselines.load(at).settle(flags, candidates, hidden);

  if (settled.changed !== null) {
    baselines.save(at, settled.changed);
  }

  return settled;
};
const identityKey = (entry: BaselineEntry) => Baseline.keyOf(entry);

const FLAGS = { baseline: undefined, update: false, init: false };

function edge(to: string, from = "a/x.py"): BaselineEntry {
  return { from, to, kind: "depends" };
}

function candidate(...targets: string[]): Candidate {
  const entries = targets.map((to) => edge(to));

  return new Candidate({
    entries,
    keys: entries.map(identityKey),
    value: {
      type: "violation",
      value: {
        violation: new Violation({
          file: "a/x.py",
          rule: { type: "forbid", pattern: "a/** -> b/**" },
          dependencies: targets.map((to) => ({
            to,
            kind: "depends",
            lines: [1],
          })),
        }),
        grown: false,
      },
    },
  });
}

function finding(id: string, files: string[]): Finding {
  return Finding.stored({
    id,
    kind: "duplication",
    severity: "violation",
    principle: "dry",
    summary: id,
    files,
  });
}

function otherCandidate(id: string, files: string[]): Candidate {
  return new Candidate({
    entries: [{ id }],
    keys: [identityKey({ id })],
    value: { type: "other", value: finding(id, files) },
  });
}

class UnreadableBaselines extends FakeBaselineRepository {
  override unreadable = new Error("unreadable");
}

describe("Ranked and BaselineReport", () => {
  it("ranks_a_candidate_with_one_known_key_as_grown", () => {
    const ranked = Ranked.of(
      [candidate("b/a.py", "b/b.py"), candidate("b/a.py")],
      [edge("b/a.py")],
    );

    expect(ranked.new).toHaveLength(1);

    const only = ranked.new[0];

    expect(only?.type).toBe("violation");

    if (only?.type === "violation") {
      expect(only.value.grown).toBe(true);
      expect(only.value.violation.dependencies).toHaveLength(1);
      expect(only.value.violation.dependencies[0]?.to).toBe("b/b.py");
    }
  });

  it("ranks_an_other_finding_whole", () => {
    const one = otherCandidate("free-text", ["c.py"]);
    const ranked = Ranked.of([one], []);

    expect(ranked.new).toHaveLength(1);
    expect(ranked.new[0]).toBe(one.value);
  });

  it("reports_only_the_fixed_entries_in_comparison_order", () => {
    const ranked = Ranked.of(
      [candidate("b/b.py")],
      [edge("b/c.py"), edge("b/b.py"), edge("b/a.py")],
    );

    expect(ranked.new).toEqual([]);
    expect(ranked.fixed).toEqual([edge("b/a.py"), edge("b/c.py")]);
  });

  it("update_with_nothing_fixed_does_not_shrink", () => {
    const baselines = new FakeBaselineRepository();
    const entries = [edge("b/a.py")];

    baselines.baselines.set(ROOT, entries);

    const settled = settleBaseline(
      baselines,
      { ...FLAGS, update: true },
      ROOT,
      [candidate("b/a.py")],
    );

    expect(settled.report.action).toBe("none");
    expect(baselines.baselines.get(ROOT)).toBe(entries);
  });

  it("init_refusal_reads_the_baseline_first", () => {
    expect(() =>
      settleBaseline(
        new UnreadableBaselines(),
        { ...FLAGS, init: true },
        ROOT,
        [],
      ),
    ).toThrow("unreadable");

    expect(() =>
      BaselineReport.beforeSettling(Baseline.stored(PATH, []), {
        ...FLAGS,
        init: true,
      }),
    ).toThrow(InvalidRequest);
  });

  it("hidden_keys_leave_fixed_only", () => {
    const ranked = Ranked.of(
      [candidate("b/new.py")],
      [edge("b/gone.py")],
    ).withoutFixedKeys(new Set([identityKey(edge("b/gone.py"))]));

    expect(ranked.fixed).toEqual([]);
    expect(ranked.violations).toHaveLength(1);
    expect(ranked.new).toHaveLength(1);
  });

  it("init_rerank_ignores_hidden_keys", () => {
    const baselines = new FakeBaselineRepository();
    const settled = settleBaseline(
      baselines,
      { ...FLAGS, init: true },
      ROOT,
      [candidate("b/a.py")],
      new Set([identityKey(edge("b/a.py"))]),
    );

    expect(settled.report.action).toBe("initialised");
    expect(settled.result.violations).toHaveLength(1);
    expect(settled.result.new).toEqual([]);
    expect(baselines.baselines.get(ROOT)).toEqual([edge("b/a.py")]);
  });

  it("narrowing_keeps_what_touches_a_named_file", () => {
    const touched = candidate("b/a.py");
    const other = otherCandidate("free-text", ["c.py"]);
    const decodable = { id: "rule-violation:depends:a/x.py->b/z.py" };
    const ranked = new Ranked({
      violations: [touched.value, other.value],
      new: [touched.value, other.value],
      fixed: [
        edge("b/q.py", "a/x.py"),
        edge("b/q.py", "d.py"),
        decodable,
        { id: "free-text" },
      ],
    }).narrowedTo(new Set(["a/x.py"]));

    expect(ranked.violations).toEqual([touched.value]);
    expect(ranked.new).toEqual([touched.value]);
    expect(ranked.fixed).toEqual([edge("b/q.py", "a/x.py"), decodable]);
  });

  it("report_serializes_as_path_present_action", () => {
    expect(JSON.stringify(new BaselineReport("p", true, "shrunk"))).toBe(
      '{"path":"p","present":true,"action":"shrunk"}',
    );
  });

  it("fixtures_check_baseline_ranks_clean", () => {
    const document = JSON.parse(
      new RepositoryFixtures().read(
        "fixtures/check/.recognizer/baselines/violations.json",
      ),
    ) as { violations: BaselineEntry[] };

    expect(document.violations).toHaveLength(2);

    const candidates = document.violations.map((entry) => {
      const identity = entry as { from: string; to: string; kind: string };

      return new Candidate({
        entries: [entry],
        keys: [identityKey(entry)],
        value: {
          type: "violation",
          value: {
            violation: new Violation({
              file: identity.from,
              rule: { type: "forbid", pattern: "a -> b" },
              dependencies: [
                { to: identity.to, kind: identity.kind, lines: [1] },
              ],
            }),
            grown: false,
          },
        },
      });
    });

    const clean = Ranked.of(candidates, document.violations);

    expect(clean.new).toEqual([]);
    expect(clean.fixed).toEqual([]);
    expect(
      Ranked.of(candidates.slice(1), document.violations).fixed,
    ).toHaveLength(1);
  });
});
