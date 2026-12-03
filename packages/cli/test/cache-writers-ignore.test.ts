import { type MarkerFacts, RepositoryRoot, UnitCache } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { ActiveRunAdapter } from "../src/adapters/filesystem/active-run-adapter.js";
import { FindingsAdapter } from "../src/adapters/filesystem/findings-adapter.js";
import { placeRunLog } from "../src/adapters/filesystem/run-log-files.js";
import { cacheFile } from "../src/adapters/filesystem/scan-cache-adapter.js";
import { ScanLockAdapter } from "../src/adapters/filesystem/scan-lock-adapter.js";
import { markerPath } from "../src/adapters/filesystem/scan-run-paths.js";
import { StructureAdapter } from "../src/adapters/filesystem/structure-adapter.js";
import { ScopeStagingAdapter } from "../src/adapters/plugins/scope-staging-adapter.js";
import { repositoryFrom } from "./repository-from.js";
import { FakeIo } from "./support/fake-io.js";

const ROOT = "/r";
const CACHE = `${ROOT}/.recognizer/cache`;
const IGNORE = `${CACHE}/.gitignore`;

const FINDINGS = {
  sensor: { name: "tally", version: "1" },
  commit: "abc",
  modified: false,
  settings: {},
  findings: [],
  inputs: {},
};

function scanned() {
  return repositoryFrom({ modules: [{ id: "a.py" }] }, "python");
}

function marker(io: FakeIo) {
  const acquired = new ScanLockAdapter(io).acquire(RepositoryRoot.of(ROOT), {
    sensors: [],
    describe: false,
  });

  if (!acquired.ok) {
    throw new Error("marker refused");
  }

  return acquired.lock;
}

const SITES: [string, (io: FakeIo) => string][] = [
  [
    "FindingsAdapter.writeUnitCache",
    (io) => {
      expect(
        new FindingsAdapter(io).writeUnitCache(
          RepositoryRoot.of(ROOT),
          UnitCache.empty(),
        ).problem,
      ).toBeNull();

      return `${CACHE}/duplication-units.json`;
    },
  ],
  [
    "FindingsAdapter.saveStructureOverlay",
    (io) => {
      new FindingsAdapter(io).saveStructureOverlay(RepositoryRoot.of(ROOT), {
        commit: "abc",
        modified: false,
        repository: scanned(),
        complexity: null,
        functionLength: {},
        duplication: null,
      });

      return `${CACHE}/overlays/structure.json`;
    },
  ],
  [
    "FindingsAdapter.save",
    (io) => {
      new FindingsAdapter(io).save(RepositoryRoot.of(ROOT), FINDINGS);

      return `${CACHE}/findings/tally.json`;
    },
  ],
  [
    "FindingsAdapter.stage",
    (io) => {
      new FindingsAdapter(io).stage(
        RepositoryRoot.of(ROOT),
        { kind: "working-tree" },
        FINDINGS,
        null,
      );

      return `${CACHE}/findings/tally.json.tmp`;
    },
  ],
  [
    "placeRunLog",
    (io) =>
      placeRunLog(io, ROOT, {
        log_version: 1,
        kind: "scan",
        started: "2026-11-02T09:30:00.120Z",
        finished: "2026-11-02T09:30:01.000Z",
        by: "ken",
        arguments: [],
        outcome: "ok",
        exit: 0,
        entries: [],
      }),
  ],
  [
    "ScanLockAdapter.acquire",
    (io) => {
      marker(io);

      return markerPath(ROOT);
    },
  ],
  [
    "ActiveRunAdapter.settleKilled",
    (io) => {
      io.alive.add(io.processId);
      marker(io).running();
      io.remove(IGNORE);
      io.alive.clear();

      new ActiveRunAdapter(io).settleKilled(RepositoryRoot.of(ROOT), {
        runId: JSON.parse(io.readFile(markerPath(ROOT))).run_id,
      } as MarkerFacts);

      expect(JSON.parse(io.readFile(markerPath(ROOT))).phase).toBe("stopped");

      return markerPath(ROOT);
    },
  ],
  [
    "ScanLockAdapter.answer",
    (io) => {
      io.alive.add(io.processId);
      marker(io).running();
      io.remove(IGNORE);
      new ScanLockAdapter(io).answer(ROOT, true);

      return `${CACHE}/scan-running.answer.json`;
    },
  ],
  [
    "StructureAdapter.save",
    (io) => {
      new StructureAdapter(io).save(ROOT, "python", scanned());

      return cacheFile(ROOT, "python");
    },
  ],
  [
    "ScopeStagingAdapter.stage",
    (io) =>
      new ScopeStagingAdapter(io).stage(
        RepositoryRoot.of("/r"),
        "scan",
        ["a"],
        undefined,
      ).modules as string,
  ],
];

describe("src/adapters cache writers leave the cache gitignore", () => {
  it.each(SITES)("%s", (_name, run) => {
    const io = new FakeIo();
    const written = run(io);

    expect(io.exists(written)).toBe(true);
    expect(io.readFile(IGNORE)).toBe("*\n");
  });

  it("a site with a hand-written cache gitignore leaves it alone", () => {
    const io = new FakeIo();

    io.writeFile(IGNORE, "custom\n");
    new StructureAdapter(io).save(ROOT, "python", scanned());

    expect(io.readFile(IGNORE)).toBe("custom\n");
  });
});
