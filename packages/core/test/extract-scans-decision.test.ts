import { describe, expect, it } from "vitest";
import {
  type ExtractCall,
  type ExtractResult,
  type ScanEvent,
  type ScanRequest,
  type SyncScanners,
  scanSync,
} from "../src/index.js";
import { createFakes } from "./fakes/container.js";
import { repositoryOf } from "./fakes/repository-of.js";
import { CoreRunScans } from "./support/run-scans.js";

const REPOSITORY = "/work/repository";

function request(overrides: Partial<ScanRequest> = {}): ScanRequest {
  return {
    repository: REPOSITORY,
    mode: "incremental",
    describe: false,
    sensors: null,
    ignoreRetiredConfig: false,
    invocation: [],
    ...overrides,
  };
}

function scannedWorld(commit: string | null = "c0ffee") {
  const fakes = createFakes(commit);

  for (const language of ["python", "rust"]) {
    fakes.scanners.languages.set(language, {
      modules: 3,
      edges: 2,
      fails: false,
    });
    fakes.structure.save(
      REPOSITORY,
      language,
      repositoryOf({ a: "", b: "", c: "" }, [], language),
    );
    fakes.scanners.cachedAt.set(language, "c0ffee");
  }

  fakes.config.readsSensorConfig = () => true;
  fakes.analysis.analysis = { enabled: true };

  return fakes;
}

function run(fakes: ReturnType<typeof createFakes>, mode: ScanRequest["mode"]) {
  const scanners: SyncScanners = {
    discover: () => fakes.scanners.discover(),
    installedPlugins: () => fakes.scanners.installedPlugins(),
    detect: () => fakes.scanners.detect(),
    cachedExtraction: (root, language) =>
      fakes.scanners.cachedExtraction(root, language),
    installedVersion: (scanner) => fakes.scanners.installedVersion(scanner),
    cachedLanguages: (root) => fakes.scanners.cachedLanguages(root),
    readCached: (root, language) => fakes.scanners.readCached(root, language),
    scanFile: (root, language) => fakes.scanners.scanFile(root, language),
    currentHash: (root, file) => fakes.scanners.currentHash(root, file),
    currentProtocol: () => fakes.scanners.currentProtocol(),
    extract: (call: ExtractCall): ExtractResult => ({
      ok: true,
      entry: {
        name: call.language,
        command: [],
        status: 0,
        outcome: "ok",
        duration_ms: 1,
        stderr: "",
      },
      repository: repositoryOf({ a: "" }, [], call.language),
      modules: 1,
      edges: 0,
    }),
  };
  const events: ScanEvent[] = [];

  scanSync(
    request({ mode }),
    { ...fakes, scanners, runScans: new CoreRunScans() },
    (event) => events.push(event),
  );

  return events.find(
    (event) => event.type === "phase" && event.phase === "extract",
  );
}

describe("extract scans decision", () => {
  it("is current and probes each detected language in order when the cheap checks pass", () => {
    const fakes = scannedWorld();
    const event = run(fakes, "incremental");

    expect(event).toMatchObject({ detail: { state: "current" } });
    expect(fakes.scanners.versionProbes).toEqual(["python", "rust"]);
  });

  it("runs as forced without probing a scanner", () => {
    const fakes = scannedWorld();
    const event = run(fakes, "full");

    expect(event).toMatchObject({
      detail: { state: "run", reason: "forced" },
    });
    expect(fakes.scanners.versionProbes).toEqual([]);
  });

  it("runs on no commit without probing a scanner", () => {
    const fakes = scannedWorld(null);
    const event = run(fakes, "incremental");

    expect(event).toMatchObject({
      detail: { state: "run", reason: "no-commit" },
    });
    expect(fakes.scanners.versionProbes).toEqual([]);
  });

  it("runs on a dirty tree without probing a scanner", () => {
    const fakes = scannedWorld();

    fakes.git.modified = true;

    const event = run(fakes, "incremental");

    expect(event).toMatchObject({
      detail: { state: "run", reason: "dirty" },
    });
    expect(fakes.scanners.versionProbes).toEqual([]);
  });
});
