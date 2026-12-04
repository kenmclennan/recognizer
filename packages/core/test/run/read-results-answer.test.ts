import { describe, expect, it } from "vitest";
import { RepositoryRoot } from "../../src/domain/shared/repository-root.value-object.js";
import {
  Baseline,
  Finding,
  MeasuredFiles,
  type Overlay,
  type ReadResultsAnswerPorts,
  ReadResultsAnswerUseCase,
  type Repository,
  type RepositoryState,
  type ResultsRequest,
  type RunRecord,
  type SensorFindings,
  SensorResult,
  Staleness,
  SuiteStandings,
  TestsDigest,
} from "../../src/index.js";
import { breaching } from "../analysis/analysis-world.js";
import { FakeBaselineRepository } from "../fakes/fake-baseline-repository.js";
import { FakeFindingsRepository } from "../fakes/fake-findings-repository.js";
import { FakeRunLogRepository } from "../fakes/fake-run-log-repository.js";
import { FakeSensorCatalog } from "../fakes/fake-sensor-catalog.js";
import { FakeSensors } from "../fakes/fake-sensors.js";

const ROOT = "/repo";
const BASELINE = ROOT;
const STRUCTURE: Repository = breaching();

function world() {
  const findings = new FakeFindingsRepository();
  const runLog = new FakeRunLogRepository();
  const baselines = new FakeBaselineRepository();
  const catalog = new FakeSensorCatalog(new FakeSensors([]));
  const ports: ReadResultsAnswerPorts = {
    findings,
    runLog,
    baselines,
    catalog,
  };

  return { findings, runLog, baselines, catalog, ports };
}

function stateOf(
  revision = 1,
  reported: Record<string, string> = {},
): RepositoryState {
  return {
    revision,
    results: Object.fromEntries(
      Object.entries(reported).map(([name, reportedAt]) => [
        name,
        {
          findingsUnreadable: 0,
          overlayUnreadable: 0,
          results: [
            {
              commit: "c",
              modified: true,
              findings: null,
              overlay: null,
              inputsDigest: null,
              testsDigest: null,
              reportedAt,
              findingsUnreadable: false,
              overlayUnreadable: false,
            },
          ],
        },
      ]),
    ),
  } as unknown as RepositoryState;
}

function request(over: Partial<ResultsRequest> = {}): ResultsRequest {
  return {
    root: RepositoryRoot.of(ROOT),
    state: stateOf(),
    structure: STRUCTURE,
    tests: TestsDigest.NONE,
    policy: null,
    narrowedByPolicy: [],
    published: [],
    ...over,
  };
}

function violation(): Finding {
  return Finding.stored({
    id: "violation:a/x.py->b/y.py",
    kind: "rule-violation",
    severity: "violation",
    principle: "dependency-rule",
    summary: "depends on b/y.py at line 1",
    files: ["a/x.py"],
    dependencies: [
      {
        from: "a/x.py",
        to: "b/y.py",
        kind: "depends",
        lines: [1],
        rules: [{ type: "forbid", pattern: "a/x.py->b/y.py" }],
      },
    ],
  });
}

function documentOf(name: string): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    findings: [violation()],
    suites: [],
    inputs: new MeasuredFiles(STRUCTURE, null).inputs(),
  };
}

function hold(findings: FakeFindingsRepository, name: string): SensorFindings {
  const document = documentOf(name);

  findings.stored.set(name, { name, status: "read", document });

  return document;
}

function scanRecord(
  finished: string,
  entries: RunRecord["entries"] = [],
): RunRecord {
  return {
    log_version: 1,
    kind: "scan",
    started: finished,
    finished,
    by: "tester",
    arguments: ["scan"],
    outcome: "ok",
    exit: 0,
    phases: [{ phase: "sense", entries: [...(entries ?? [])] }],
  };
}

describe("readResultsAnswer", () => {
  it("answers a readable document's header, freshness, split, visible and suites equal to the core functions over the same inputs", () => {
    const { findings, ports } = world();
    const document = hold(findings, "lint");

    const held = new ReadResultsAnswerUseCase(ports).answer(request()).plugins
      .lint;
    const split = SensorResult.of(document).split(
      new Staleness(STRUCTURE, TestsDigest.NONE),
    );

    expect(split.shown.length).toBeGreaterThan(0);
    expect(held).toBeDefined();
    expect(Object.hasOwn(held?.findings ?? {}, "findings")).toBe(false);
    expect(Object.hasOwn(held?.findings ?? {}, "suites")).toBe(false);
    expect(held?.freshness).toEqual(
      new Staleness(STRUCTURE, TestsDigest.NONE).of({
        inputs: new MeasuredFiles(STRUCTURE, null).inputs(),
      }),
    );
    expect(held?.shown).toEqual(split.shown);
    expect(held?.hidden).toEqual(split.hidden);
    expect(held?.visible).toEqual(
      SensorResult.of(document).visible(
        new Staleness(STRUCTURE, TestsDigest.NONE),
        Baseline.absent(BASELINE).acceptance(),
      ),
    );
    expect(held?.suites).toEqual(new SuiteStandings(document.suites).all());
  });

  it("omits a baselined violation from visible and keeps it in shown", () => {
    const { findings, baselines, ports } = world();

    hold(findings, "lint");
    baselines.baselines.set(BASELINE, [
      { from: "a/x.py", to: "b/y.py", kind: "depends" },
    ]);

    const held = new ReadResultsAnswerUseCase(ports).answer(request()).plugins
      .lint;

    expect(held?.shown?.map((one) => one.id)).toEqual([
      "violation:a/x.py->b/y.py",
    ]);
    expect(held?.visible).toEqual([]);
  });

  it("accepts nothing when the baseline is absent or its read throws, and names the read's problem", () => {
    const { findings, baselines, ports } = world();

    hold(findings, "lint");

    const absent = new ReadResultsAnswerUseCase(ports).answer(request()).plugins
      .lint;

    baselines.baselines.set(BASELINE, [
      { from: "a/x.py", to: "b/y.py", kind: "depends" },
    ]);
    baselines.unreadable = new Error("the baseline does not parse");

    const answer = new ReadResultsAnswerUseCase(ports).answer(request());
    const unreadable = answer.plugins.lint;

    for (const held of [absent, unreadable]) {
      expect(held?.shown?.map((one) => one.id)).toEqual([
        "violation:a/x.py->b/y.py",
      ]);
      expect(held?.visible).toEqual(held?.shown);
    }

    expect(answer.baselineProblem).toBe("the baseline does not parse");
  });

  it("names an unreadable document's problem, leaves it out of the document order and answers the readable one", () => {
    const { findings, ports } = world();

    hold(findings, "lint");
    findings.invalidate("crap", "the document is not valid JSON");

    const answer = new ReadResultsAnswerUseCase(ports).answer(request());

    expect(answer.documentOrder).toEqual(["lint"]);
    expect(answer.plugins.crap).toMatchObject({
      findingsProblem: "the document is not valid JSON",
      findings: null,
      shown: null,
      hidden: null,
      visible: null,
      measured: null,
    });
    expect(answer.plugins.lint?.findings).not.toBeNull();
    expect(answer.plugins.lint?.shown).not.toBeNull();
    expect(answer.plugins.lint?.visible).not.toBeNull();
    expect(answer.plugins.lint?.findingsProblem).toBeNull();
  });

  it("answers a read overlay and an unreadable overlay's problem", () => {
    const { findings, ports } = world();
    const overlay = { overlay_version: 2, commit: "c" } as unknown as Overlay;

    findings.storedOverlays.set("crap", {
      name: "crap",
      status: "read",
      overlay,
    });
    findings.storedOverlays.set("lint", {
      name: "lint",
      status: "invalid",
      reason: "the overlay is not valid",
    });

    const answer = new ReadResultsAnswerUseCase(ports).answer(request());

    expect(answer.plugins.crap?.overlay).toEqual(overlay);
    expect(answer.plugins.crap?.overlayProblem).toBeNull();
    expect(answer.plugins.lint?.overlay).toBeNull();
    expect(answer.plugins.lint?.overlayProblem).toBe(
      "the overlay is not valid",
    );
  });

  it("answers a registered sensor's refusal and passes on a failed sensor listing", () => {
    const { runLog, catalog, ports } = world();

    catalog.named = ["crap"];
    runLog.record(
      RepositoryRoot.of(ROOT),
      scanRecord("2026-11-02T09:00:05.000Z", [
        {
          name: "crap",
          command: ["x"],
          status: 1,
          outcome: "failed",
          duration_ms: 1,
          stderr: "",
          reason: "tests failed",
        },
      ]),
    );

    expect(
      Object.keys(
        new ReadResultsAnswerUseCase(ports).answer(request()).refusals,
      ),
    ).toEqual(["crap"]);

    catalog.failReads = true;

    expect(() =>
      new ReadResultsAnswerUseCase(ports).answer(request()),
    ).toThrow();
  });

  it("answers the newest finished scan record as the last run and null for an empty run log", () => {
    const empty = world();

    expect(
      new ReadResultsAnswerUseCase(empty.ports).answer(request()).lastRun,
    ).toBeNull();

    const { runLog, ports } = world();

    runLog.record(
      RepositoryRoot.of(ROOT),
      scanRecord("2026-11-02T09:00:05.000Z"),
    );
    runLog.record(
      RepositoryRoot.of(ROOT),
      scanRecord("2026-11-03T09:00:05.000Z"),
    );

    const newest = runLog.recent(RepositoryRoot.of(ROOT))[0]?.name;

    expect(newest).toBeDefined();
    expect(newest).toContain("20261103");
    expect(new ReadResultsAnswerUseCase(ports).answer(request()).lastRun).toBe(
      newest,
    );
  });

  it("answers the state's revision and each plugin's reported time", () => {
    const { findings, ports } = world();
    const reportedAt = "2026-11-02T09:00:05.000Z";

    hold(findings, "lint");

    const answer = new ReadResultsAnswerUseCase(ports).answer(
      request({ state: stateOf(7, { lint: reportedAt }) }),
    );

    expect(answer.revision).toBe(7);
    expect(answer.plugins.lint?.modifiedMs).toBe(Date.parse(reportedAt));
  });
});
