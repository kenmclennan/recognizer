import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunKind, RunLogRepository, RunRecord } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeRunLogRepository } from "../../../core/test/fakes/fake-run-log-repository.js";
import { RunLogAdapter } from "../../src/adapters/filesystem/run-log-adapter.js";
import { logDirectory } from "../../src/adapters/filesystem/run-log-files.js";
import { nodeIo } from "../../src/cli.js";
import { validateRunRecord } from "../../src/log-document.js";

interface Seen {
  runId: string | undefined;
  outcome: string;
}

interface Made {
  repository: RunLogRepository;
  root: string;
  records: () => Seen[];
  seedInvalid: (name: string) => void;
}

const START = Date.parse("2026-11-27T02:38:51.494Z");

function killed(runId: string, startedAt: number) {
  return {
    runId,
    startedAt: new Date(startedAt).toISOString(),
    startedBy: "cli",
    running: [],
  };
}

function scanAt(started: string, kind: RunKind = "scan"): RunRecord {
  return {
    log_version: 1,
    kind,
    started,
    finished: started,
    by: "tester",
    arguments: [kind],
    outcome: "ok",
    exit: 0,
    entries: [
      {
        name: "python",
        command: ["recognizer-scan-python"],
        status: 0,
        outcome: "ok",
        duration_ms: 1,
        stderr: "",
      },
    ],
  };
}

function suite(title: string, make: () => Made): void {
  describe(title, () => {
    it.each([60_000, -60_000])(
      "a_killed_run_is_settled_in_place_whatever_its_start_time (offset %i ms)",
      (offset) => {
        const { repository, root, records } = make();

        repository.open(root, START, "tester", ["scan"], "run-a");

        expect(records()).toHaveLength(1);

        repository.settleKilled(root, killed("run-a", START + offset));

        expect(records()).toEqual([{ runId: "run-a", outcome: "stopped" }]);
      },
    );

    it("a_killed_run_leaves_every_other_runs_open_record_alone", () => {
      const { repository, root, records } = make();

      repository.open(root, START, "tester", ["scan"], "run-a");
      repository.open(root, START + 1000, "tester", ["scan"], "run-b");
      repository.settleKilled(root, killed("run-b", START + 1000));

      const byId = () =>
        Object.fromEntries(records().map((one) => [one.runId, one.outcome]));

      expect(records()).toHaveLength(2);
      expect(byId()).toEqual({ "run-a": "running", "run-b": "stopped" });

      repository.settleKilled(root, killed("run-c", START + 2000));

      expect(records()).toHaveLength(3);
      expect(byId()).toEqual({
        "run-a": "running",
        "run-b": "stopped",
        "run-c": "stopped",
      });
    });

    it("settling_the_same_killed_run_twice_leaves_one_stopped_record", () => {
      const { repository, root, records } = make();

      repository.open(root, START, "tester", ["scan"], "run-a");
      repository.settleKilled(root, killed("run-a", START + 60_000));
      repository.settleKilled(root, killed("run-a", START + 60_000));

      expect(records()).toEqual([{ runId: "run-a", outcome: "stopped" }]);
    });

    it("list reports an invalid file as skipped and lists the rest", () => {
      const { repository, root, seedInvalid } = make();

      repository.record(root, scanAt("2026-11-02T09:30:00.100Z"));
      seedInvalid("20261102T093000500Z-sense.json");

      const mixed = repository.list(root);

      expect(mixed.runs).toHaveLength(1);
      expect(mixed.skipped.map((one) => one.id)).toEqual([
        "20261102T093000500Z-sense",
      ]);
    });

    it("list of only valid files skips nothing and of only invalid files lists nothing", () => {
      const valid = make();

      valid.repository.record(valid.root, scanAt("2026-11-02T09:30:00.100Z"));

      expect(valid.repository.list(valid.root).skipped).toEqual([]);

      const broken = make();

      broken.seedInvalid("20261102T093000500Z-sense.json");

      const listed = broken.repository.list(broken.root);

      expect(listed.runs).toEqual([]);
      expect(listed.skipped).toHaveLength(1);
    });

    it("read returns not-an-id, missing and invalid", () => {
      const { repository, root, seedInvalid } = make();

      seedInvalid("20261102T093000500Z-sense.json");

      expect(repository.read(root, "../x")).toEqual({ status: "not-an-id" });
      expect(repository.read(root, "20261102T093000600Z-scan")).toEqual({
        status: "missing",
      });
      expect(repository.read(root, "20261102T093000500Z-sense").status).toBe(
        "invalid",
      );
    });

    it("latest is null for an empty folder", () => {
      const { repository, root } = make();

      expect(repository.latest(root)).toBeNull();
    });

    it("recent returns scan and sense files and not describe or setup files", () => {
      const { repository, root } = make();

      repository.record(root, scanAt("2026-11-02T09:00:00.000Z"));
      repository.record(root, scanAt("2026-11-02T09:01:00.000Z", "describe"));
      repository.record(root, scanAt("2026-11-02T09:02:00.000Z", "setup"));
      repository.record(root, scanAt("2026-11-02T09:03:00.000Z", "sense"));

      expect(repository.recent(root).map((one) => one.record.kind)).toEqual([
        "sense",
        "scan",
      ]);
    });

    it("recent keeps the newest fifty history files and no others", () => {
      const { repository, root } = make();

      for (let index = 0; index < 52; index += 1) {
        repository.record(
          root,
          scanAt(new Date(Date.UTC(2026, 10, 2, 9, 0, index)).toISOString()),
        );
      }

      repository.record(root, scanAt("2026-11-02T08:00:00.000Z", "describe"));
      repository.record(root, scanAt("2026-11-02T08:01:00.000Z", "setup"));

      const recent = repository.recent(root);

      expect(recent).toHaveLength(50);
      expect(recent.every((one) => /-scan\.json$/.test(one.name))).toBe(true);
      expect(recent[0]?.name).toBe("20261102T090051000Z-scan.json");
      expect(recent[49]?.name).toBe("20261102T090002000Z-scan.json");
    });
  });
}

suite("Run log contract (fake)", () => {
  const repository = new FakeRunLogRepository();

  return {
    repository,
    root: "/work/repository",
    seedInvalid: (name) => {
      repository.invalid.set(name, "not valid");
    },
    records: () =>
      repository.records.map((one) => ({
        runId: one.runId,
        outcome: one.outcome,
      })),
  };
});

suite("Run log contract (real adapter)", () => {
  const root = makeTempDir("run-log-contract-");

  return {
    repository: new RunLogAdapter(nodeIo()),
    root,
    seedInvalid: (name) => {
      mkdirSync(logDirectory(root), { recursive: true });
      writeFileSync(join(logDirectory(root), name), "not json");
    },
    records: () => {
      const directory = logDirectory(root);

      try {
        return readdirSync(directory)
          .filter((name) => name.endsWith("-scan.json"))
          .sort()
          .map((name) => {
            const record = validateRunRecord(
              JSON.parse(readFileSync(join(directory, name), "utf8")),
            );

            return { runId: record.run_id, outcome: record.outcome };
          });
      } catch {
        return [];
      }
    },
  };
});

describe("Run log adapter document", () => {
  it("writes an analysis phase as structure", () => {
    const root = makeTempDir("run-log-document-");
    const log = new RunLogAdapter(nodeIo()).open(
      root,
      START,
      "tester",
      ["scan"],
      "run-a",
    );

    log.update([{ phase: "analysis", entries: [] }]);

    const directory = logDirectory(root);
    const [name] = readdirSync(directory).filter((one) =>
      one.endsWith("-scan.json"),
    );
    const record = validateRunRecord(
      JSON.parse(readFileSync(join(directory, name as string), "utf8")),
    );

    expect(record.phases?.map((phase) => phase.phase)).toEqual(["structure"]);
  });
});

describe("Run log adapter failures", () => {
  it("record returns the failure message instead of throwing", () => {
    const failing = {
      ...nodeIo(),
      writeFile: () => {
        throw new Error("disk full");
      },
    };

    expect(
      new RunLogAdapter(failing).record(
        makeTempDir("run-log-record-"),
        scanAt("2026-11-02T09:30:00.100Z"),
      ),
    ).toBe("disk full");
  });

  it("recent skips a file over the size cap", () => {
    const root = makeTempDir("run-log-cap-");
    const repository = new RunLogAdapter(nodeIo());

    repository.record(root, scanAt("2026-11-02T09:30:00.100Z"));
    writeFileSync(
      join(logDirectory(root), "20261102T093000500Z-scan.json"),
      " ".repeat(2 * 1024 * 1024 + 1),
    );

    expect(repository.recent(root).map((one) => one.name)).toEqual([
      "20261102T093000100Z-scan.json",
    ]);
  });
});
