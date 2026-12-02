import { describe, expect, it } from "vitest";
import {
  Finding,
  type LoadFindingsPorts,
  loadFindings,
  measuredInputs,
  type SensorFindings,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { breaching, ROOT } from "./analysis-world.js";

function world() {
  const fakes = createFakes();
  const said: string[] = [];
  const ports: LoadFindingsPorts = {
    catalog: fakes.catalog,
    findings: fakes.findings,
    source: fakes.source,
    repositoryFiles: fakes.repositoryFiles,
    digest: fakes.digest,
    testReports: fakes.testReports,
    languages: fakes.languages,
  };
  const load = (commit: string | null) =>
    loadFindings(
      ports,
      (_stream, text) => {
        said.push(text);
      },
      ROOT,
      breaching(commit),
    );

  return { fakes, said, load };
}

function held(name: string, commit: string | null): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: commit ?? "c0ffee",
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
    inputs: measuredInputs(breaching(commit)),
  };
}

describe("loadFindings", () => {
  it("loadFindings reads stored documents and writes nothing", () => {
    const { fakes, said, load } = world();

    fakes.catalog.named.push("structure");
    fakes.findings.stored.set("structure", {
      name: "structure",
      status: "read",
      document: held("structure", "c0ffee"),
    });

    const documents = load("c0ffee");

    expect(documents.map(({ sensor }) => sensor.name)).toEqual(["structure"]);
    expect(documents[0]?.findings).toHaveLength(1);
    expect(fakes.findings.saved).toEqual([]);
    expect(fakes.sensors.ran).toEqual([]);
    expect(said).toEqual([]);
  });

  it("returns no document for a sensor that has not run and says so", () => {
    const { fakes, said, load } = world();

    fakes.catalog.named.push("structure");

    expect(load("c0ffee")).toEqual([]);
    expect(fakes.findings.saved).toEqual([]);
    expect(said).toEqual([
      "not measured: structure has no current results (missing): run recognizer scan --sense structure\n",
    ]);
  });

  it("reports mixed registered files by name", () => {
    const { fakes, load } = world();

    fakes.catalog.named.push("crap", "structure");
    fakes.findings.stored.set("crap", {
      name: "crap",
      status: "read",
      document: held("crap", "c0ffee"),
    });
    fakes.findings.stored.set("structure", {
      name: "structure",
      status: "read",
      document: held("structure", "c0ffee"),
    });
    fakes.findings.stored.set("ignored", {
      name: "ignored",
      status: "read",
      document: held("ignored", "c0ffee"),
    });

    expect(load("c0ffee").map(({ sensor }) => sensor.name)).toEqual([
      "crap",
      "structure",
    ]);
  });
});
