import { describe, expect, it } from "vitest";
import {
  Finding,
  measuredInputs,
  type Repository,
  readSensorResults,
  type SensorFindings,
} from "../../src/index.js";
import { breaching, ROOT } from "../analysis/analysis-world.js";
import { createFakes, type Fakes } from "../fakes/container.js";

function read(fakes: Fakes, repository: Repository) {
  const said: string[] = [];
  const results = readSensorResults(
    {
      catalog: fakes.catalog,
      findings: fakes.findings,
      source: fakes.source,
      repositoryFiles: fakes.repositoryFiles,
      digest: fakes.digest,
      testReports: fakes.testReports,
      languages: fakes.languages,
    },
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
    inputs: measuredInputs(repository),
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
});
