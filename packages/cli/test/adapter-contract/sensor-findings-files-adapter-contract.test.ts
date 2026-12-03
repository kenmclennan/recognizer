import {
  Finding,
  MeasuredFiles,
  type Repository,
  RepositoryRoot,
  type SensorFindings,
  type SensorFindingsFiles,
  type StoredFindings,
  type StoredOverlay,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { createFakes } from "../../../core/test/fakes/container.js";
import { FakeSensorFindingsFiles } from "../../../core/test/fakes/fake-sensor-findings-files.js";
import {
  SensorFindingsFilesAdapter,
  type SensorFindingsFilesPorts,
} from "../../src/adapters/filesystem/filesystem-sensor-findings-files-adapter.js";
import { repositoryFrom } from "../support/repository-from.js";

const ROOT = RepositoryRoot.of("/r");

interface StoredReads {
  stored: Map<string, StoredFindings>;
  storedOverlays: Map<string, StoredOverlay>;
}

interface World {
  files: SensorFindingsFiles;
  findings: StoredReads;
}

function breaching(): Repository {
  return repositoryFrom({
    commit: "c0ffee",
    modules: [
      { id: "a/x.py", kind: "module" },
      { id: "b/y.py", kind: "module" },
    ],
    files: [
      { path: "a/x.py", hash: "1".repeat(64) },
      { path: "b/y.py", hash: "2".repeat(64) },
    ],
  });
}

function documentOf(name: string, repository: Repository): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c0ffee",
    modified: false,
    settings: {},
    findings: [
      Finding.stored({
        id: `${name}:a/x.py`,
        kind: name,
        severity: "violation",
        principle: "p",
        summary: "s",
        files: ["a/x.py"],
      }),
    ],
    inputs: new MeasuredFiles(repository, null).inputs(),
  };
}

function gather(world: World, allowed: string[]) {
  const said: string[] = [];
  const stored = world.files.gather(
    (_stream, text) => {
      said.push(text);
    },
    ROOT,
    breaching(),
    allowed,
  );

  return { stored, said };
}

function suite(title: string, make: () => World): void {
  describe(title, () => {
    it("answers a current sensor's findings with nothing hidden and no tests digest", () => {
      const world = make();

      world.findings.stored.set("alpha", {
        name: "alpha",
        status: "read",
        document: documentOf("alpha", breaching()),
      });

      const { stored, said } = gather(world, ["alpha"]);

      expect(
        stored.gathered.map((one) =>
          one.status === "read" ? [one.name, one.valid] : [one.name],
        ),
      ).toEqual([["alpha", true]]);
      expect([...stored.hiddenKeys]).toEqual([]);
      expect(stored.overlays).toEqual([]);
      expect(stored.tests.kind).toBe("none");
      expect(said).toEqual([]);
    });

    it("reports a findings file that failed to read instead of answering it as absent", () => {
      const world = make();

      world.findings.stored.set("alpha", {
        name: "alpha",
        status: "invalid",
        reason: "not JSON",
      });

      const { stored, said } = gather(world, ["alpha"]);

      expect(stored.gathered).toEqual([
        { name: "alpha", status: "invalid", reason: "not JSON" },
      ]);
      expect(said).toEqual(["invalid alpha: not JSON\n"]);
    });

    it("keeps an overlay that failed to read in the answer", () => {
      const world = make();

      world.findings.storedOverlays.set("alpha", {
        name: "alpha",
        status: "invalid",
        reason: "bad overlay",
      });

      const { stored } = gather(world, ["alpha"]);

      expect(stored.overlays).toEqual([
        { name: "alpha", status: "invalid", reason: "bad overlay" },
      ]);
    });

    it("hides the violations of a stale sensor's findings by key", () => {
      const world = make();
      const document = documentOf("alpha", breaching());

      world.findings.stored.set("alpha", {
        name: "alpha",
        status: "read",
        document: {
          ...document,
          inputs: { ...document.inputs, "a/x.py": "0".repeat(64) },
        },
      });

      const { stored } = gather(world, ["alpha"]);

      expect(stored.hiddenKeys.size).toBeGreaterThan(0);
    });

    it("marks a sensor outside the allowed names as unregistered", () => {
      const world = make();

      world.findings.stored.set("ghost", {
        name: "ghost",
        status: "read",
        document: documentOf("ghost", breaching()),
      });

      const { stored, said } = gather(world, ["alpha"]);

      expect(stored.gathered).toEqual([
        { name: "ghost", status: "unregistered" },
      ]);
      expect(said).toEqual(["ignored unregistered ghost\n"]);
    });
  });
}

suite("SensorFindingsFiles contract (fake)", () => {
  const fakes = createFakes();

  return {
    files: new FakeSensorFindingsFiles(
      fakes.findings,
      fakes,
    ) as unknown as SensorFindingsFiles,
    findings: fakes.findings as unknown as StoredReads,
  };
});

suite("SensorFindingsFiles contract (adapter)", () => {
  const fakes = createFakes();

  return {
    files: new SensorFindingsFilesAdapter(
      fakes as unknown as SensorFindingsFilesPorts,
    ),
    findings: fakes.findings as unknown as StoredReads,
  };
});
