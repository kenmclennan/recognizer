import { describe, expect, it } from "vitest";
import {
  Finding,
  MeasuredFiles,
  type Overlay,
  ReadSensorResultsUseCase,
  type Repository,
  RepositoryRoot,
  type SensorFindings,
  TestsDigest,
} from "../../src/index.js";
import { breaching, ROOT } from "../analysis/analysis-world.js";
import { createFakes, type Fakes } from "../fakes/container.js";

function read(fakes: Fakes, repository: Repository) {
  const said: string[] = [];
  const results = new ReadSensorResultsUseCase({
    catalog: fakes.catalog,
    files: fakes.sensorFindings,
  }).read(
    (_stream, text) => {
      said.push(text);
    },
    ROOT,
    repository,
  );

  return { results, said };
}

function document(name: string, repository: Repository): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c0ffee",
    modified: false,
    settings: {},
    findings: [
      Finding.stored({
        id: `${name}:a/x.py`,
        kind: name,
        severity: "warning",
        principle: "p",
        summary: "s",
        files: ["a/x.py"],
      }),
    ],
    inputs: new MeasuredFiles(repository, null).inputs(),
  };
}

function hold(
  fakes: Fakes,
  repository: Repository,
  name: string,
  stale = false,
  parts: { part: string; reason: string }[] = [],
): void {
  fakes.catalog.named.push(name);
  fakes.findings.stored.set(name, {
    name,
    status: "read",
    document: {
      ...document(name, repository),
      ...(stale ? { inputs: undefined } : {}),
      ...(parts.length > 0 ? { unmeasuredParts: parts } : {}),
    },
  });
}

function testsOverlay(repository: Repository, tests: string): Overlay {
  return {
    overlay_version: 2,
    commit: "c0ffee",
    modified: false,
    producer: { name: "coverage", version: "1" },
    metrics: [
      {
        name: "covered",
        type: "count" as const,
        granularity: "module" as const,
        bad: "low" as const,
      },
    ],
    values: { covered: { "a/x.py": 3 } },
    inputs: new MeasuredFiles(repository, null).inputs(),
    tests,
  };
}

function holdTestsOverlay(
  fakes: Fakes,
  repository: Repository,
  tests: string,
): void {
  fakes.findings.storedOverlays.set("coverage", {
    name: "coverage",
    status: "read",
    overlay: testsOverlay(repository, tests),
  });
}

function currentTests(fakes: Fakes, repository: Repository): string {
  return TestsDigest.over(
    fakes.testHashes.read(RepositoryRoot.of(ROOT), repository.scannedHashes()),
    fakes.digest,
  ).value() as string;
}

describe("readSensorResults", () => {
  it("reads current findings and starts no sensor", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha");
    hold(fakes, repository, "beta");

    const { results } = read(fakes, repository);

    expect(results.sensors.map((one) => [one.name, one.status])).toEqual([
      ["alpha", "ran"],
      ["beta", "ran"],
    ]);
    expect(results.notMeasured).toEqual([]);
    expect(results.measured).toBe(true);
    expect(fakes.sensors.calls).toEqual([]);
  });

  it("a ran sensor's unmeasured parts are listed and said on stderr", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha", false, [
      { part: "one", reason: "because a" },
      { part: "two", reason: "because b" },
    ]);
    hold(fakes, repository, "beta");

    const { results, said } = read(fakes, repository);

    expect(results.unmeasuredParts).toEqual([
      { sensor: "alpha", part: "one", reason: "because a" },
      { sensor: "alpha", part: "two", reason: "because b" },
    ]);
    expect(said).toContain(
      "not measured: alpha did not measure one: because a\n",
    );
    expect(said).toContain(
      "not measured: alpha did not measure two: because b\n",
    );
    expect(results.notMeasured).toEqual([]);
    expect(results.measured).toBe(true);
  });

  it("a stale sensor contributes no unmeasured parts", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha", false, [{ part: "one", reason: "r" }]);
    hold(fakes, repository, "beta", true, [{ part: "old", reason: "r" }]);

    const { results } = read(fakes, repository);

    expect(results.unmeasuredParts.map((one) => one.part)).toEqual(["one"]);
    expect(results.notMeasured).toEqual([{ sensor: "beta", state: "stale" }]);
  });

  it("no sensor carrying parts says nothing", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha");

    const { results, said } = read(fakes, repository);

    expect(results.unmeasuredParts).toEqual([]);
    expect(said.some((line) => line.includes("did not measure"))).toBe(false);
  });

  it("a missing and a stale sensor are marked not measured", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha");
    hold(fakes, repository, "beta", true);
    fakes.catalog.named.push("gamma");

    const { results, said } = read(fakes, repository);

    expect(results.sensors.find((one) => one.name === "alpha")?.status).toBe(
      "ran",
    );
    expect(results.notMeasured).toEqual([
      { sensor: "beta", state: "stale" },
      { sensor: "gamma", state: "missing" },
    ]);
    expect(said).toContain(
      "not measured: beta has no current results (stale): run recognizer scan --sense beta\n",
    );
    expect(said).toContain(
      "not measured: gamma has no current results (missing): run recognizer scan --sense gamma\n",
    );
  });

  it("a findings file of an unregistered sensor is ignored", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha");
    fakes.findings.stored.set("stray", {
      name: "stray",
      status: "read",
      document: document("stray", repository),
    });

    const { results, said } = read(fakes, repository);

    expect(results.sensors.map((one) => one.name)).toEqual(["alpha"]);
    expect(said).toContain("ignored unregistered stray\n");
  });

  it("names exactly the stale and missing ones among three sensors", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "alpha");
    hold(fakes, repository, "beta", true);
    fakes.catalog.named.push("gamma");

    expect(read(fakes, repository).results.notMeasured).toHaveLength(2);
  });

  it("a registered structure sensor is read like any other", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    hold(fakes, repository, "structure");

    const { results } = read(fakes, repository);

    expect(results.documents.map(({ sensor }) => sensor.name)).toEqual([
      "structure",
    ]);
    expect(results.sensors).toEqual([{ name: "structure", status: "ran" }]);
  });

  it("an_overlay_whose_test_reports_cannot_be_read_is_not_measured_with_the_reason_never_stale", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    holdTestsOverlay(fakes, repository, currentTests(fakes, repository));
    fakes.testReports.reported = null;

    const { results, said } = read(fakes, repository);

    expect(said).toContain(
      "not measured: coverage overlay: test reports could not be read: the test report failed\n",
    );
    expect(said.filter((line) => line.includes("stale"))).toEqual([]);
    expect(results.coupling.modules).toBeNull();
  });

  it("a_findings_document_whose_test_reports_cannot_be_read_is_not_measured_with_the_reason_never_stale", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.catalog.named.push("alpha");
    fakes.findings.stored.set("alpha", {
      name: "alpha",
      status: "read",
      document: {
        ...document("alpha", repository),
        tests: currentTests(fakes, repository),
      },
    });
    fakes.testReports.reported = null;

    const { results, said } = read(fakes, repository);
    const reason = "test reports could not be read: the test report failed";

    expect(said).toContain(`not measured: alpha: ${reason}\n`);
    expect(said.filter((line) => line.includes("stale"))).toEqual([]);
    expect(results.documents).toEqual([]);
    expect(results.sensors).toEqual([
      { name: "alpha", status: "not-measured", reason, measured: false },
    ]);
    expect(results.notMeasured).toEqual([
      { sensor: "alpha", state: "not-measured", reason },
    ]);
  });

  it("an_overlay_whose_test_reports_read_and_match_is_measured", () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    holdTestsOverlay(fakes, repository, currentTests(fakes, repository));

    const { results, said } = read(fakes, repository);

    expect(said.filter((line) => line.startsWith("not measured"))).toEqual([]);
    expect(results.coupling.modules).toEqual([
      { id: "a/x.py", kind: "module", covered: 3 },
    ]);
  });
});
