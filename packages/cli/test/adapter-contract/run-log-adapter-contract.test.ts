import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunKind, RunLogRepository, RunRecord } from "@recognizer/core";
import { Invocation, RepositoryRoot, RunId } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeRunLogRepository } from "../../../core/test/fakes/fake-run-log-repository.js";
import { RunLogAdapter } from "../../src/adapters/filesystem/run-log-adapter.js";
import { logDirectory } from "../../src/adapters/filesystem/run-log-files.js";
import { nodeIo } from "../../src/cli.js";
import { validateRunRecord } from "../../src/log-document.js";
import type {
  RunPhase as DocumentRunPhase,
  RunRecord as DocumentRunRecord,
} from "../../src/run-log.js";
import { REPO } from "../helpers.js";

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

function runId(text: string): RunId {
  return RunId.parse(text) as RunId;
}

function killed(runId: string, startedAt: number) {
  return {
    runId,
    startedAt: new Date(startedAt).toISOString(),
    startedBy: "cli",
    running: [],
  };
}

const LEGACY_STRUCTURE_PHASE: DocumentRunPhase = {
  phase: "structure",
  entries: [
    {
      name: "structure",
      command: [],
      status: null,
      outcome: "failed",
      duration_ms: 5,
      stderr: "",
    },
  ],
  duration_ms: 5,
};

function legacyStructureRecord(): DocumentRunRecord {
  const original = validateRunRecord(
    JSON.parse(
      readFileSync(
        join(REPO, "schema/log-examples/valid/scan-phases-timed.json"),
        "utf8",
      ),
    ),
  );
  const [extract, ...rest] = original.phases ?? [];

  return validateRunRecord({
    ...original,
    phases: [extract, LEGACY_STRUCTURE_PHASE, ...rest],
  });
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

        repository.open(
          RepositoryRoot.of(root),
          START,
          "tester",
          Invocation.of(["scan"]),
          "run-a",
        );

        expect(records()).toHaveLength(1);

        repository.settleKilled(
          RepositoryRoot.of(root),
          killed("run-a", START + offset),
        );

        expect(records()).toEqual([{ runId: "run-a", outcome: "stopped" }]);
      },
    );

    it("a_killed_run_leaves_every_other_runs_open_record_alone", () => {
      const { repository, root, records } = make();

      repository.open(
        RepositoryRoot.of(root),
        START,
        "tester",
        Invocation.of(["scan"]),
        "run-a",
      );
      repository.open(
        RepositoryRoot.of(root),
        START + 1000,
        "tester",
        Invocation.of(["scan"]),
        "run-b",
      );
      repository.settleKilled(
        RepositoryRoot.of(root),
        killed("run-b", START + 1000),
      );

      const byId = () =>
        Object.fromEntries(records().map((one) => [one.runId, one.outcome]));

      expect(records()).toHaveLength(2);
      expect(byId()).toEqual({ "run-a": "running", "run-b": "stopped" });

      repository.settleKilled(
        RepositoryRoot.of(root),
        killed("run-c", START + 2000),
      );

      expect(records()).toHaveLength(3);
      expect(byId()).toEqual({
        "run-a": "running",
        "run-b": "stopped",
        "run-c": "stopped",
      });
    });

    it("settling_the_same_killed_run_twice_leaves_one_stopped_record", () => {
      const { repository, root, records } = make();

      repository.open(
        RepositoryRoot.of(root),
        START,
        "tester",
        Invocation.of(["scan"]),
        "run-a",
      );
      repository.settleKilled(
        RepositoryRoot.of(root),
        killed("run-a", START + 60_000),
      );
      repository.settleKilled(
        RepositoryRoot.of(root),
        killed("run-a", START + 60_000),
      );

      expect(records()).toEqual([{ runId: "run-a", outcome: "stopped" }]);
    });

    it("list reports an invalid file as skipped and lists the rest", () => {
      const { repository, root, seedInvalid } = make();

      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T09:30:00.100Z"),
      );
      seedInvalid("20261102T093000500Z-sense.json");

      const mixed = repository.list(RepositoryRoot.of(root));

      expect(mixed.runs).toHaveLength(1);
      expect(mixed.skipped.map((one) => one.id)).toEqual([
        "20261102T093000500Z-sense",
      ]);
    });

    it("list of only valid files skips nothing and of only invalid files lists nothing", () => {
      const valid = make();

      valid.repository.record(
        RepositoryRoot.of(valid.root),
        scanAt("2026-11-02T09:30:00.100Z"),
      );

      expect(
        valid.repository.list(RepositoryRoot.of(valid.root)).skipped,
      ).toEqual([]);

      const broken = make();

      broken.seedInvalid("20261102T093000500Z-sense.json");

      const listed = broken.repository.list(RepositoryRoot.of(broken.root));

      expect(listed.runs).toEqual([]);
      expect(listed.skipped).toHaveLength(1);
    });

    it("read returns missing and invalid", () => {
      const { repository, root, seedInvalid } = make();

      seedInvalid("20261102T093000500Z-sense.json");

      expect(
        repository.read(
          RepositoryRoot.of(root),
          runId("20261102T093000600Z-scan"),
        ),
      ).toEqual({
        status: "missing",
      });
      expect(
        repository.read(
          RepositoryRoot.of(root),
          runId("20261102T093000500Z-sense"),
        ).status,
      ).toBe("invalid");
    });

    it("latest is null for an empty folder", () => {
      const { repository, root } = make();

      expect(repository.latest(RepositoryRoot.of(root))).toBeNull();
    });

    it("recent returns scan and sense files and not describe or setup files", () => {
      const { repository, root } = make();

      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T09:00:00.000Z"),
      );
      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T09:01:00.000Z", "describe"),
      );
      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T09:02:00.000Z", "setup"),
      );
      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T09:03:00.000Z", "sense"),
      );

      expect(
        repository
          .recent(RepositoryRoot.of(root))
          .map((one) => one.record.kind),
      ).toEqual(["sense", "scan"]);
    });

    it("recent keeps the newest fifty history files and no others", () => {
      const { repository, root } = make();

      for (let index = 0; index < 52; index += 1) {
        repository.record(
          RepositoryRoot.of(root),
          scanAt(new Date(Date.UTC(2026, 10, 2, 9, 0, index)).toISOString()),
        );
      }

      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T08:00:00.000Z", "describe"),
      );
      repository.record(
        RepositoryRoot.of(root),
        scanAt("2026-11-02T08:01:00.000Z", "setup"),
      );

      const recent = repository.recent(RepositoryRoot.of(root));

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
  it("a stored structure phase is left out when the record is read", () => {
    const root = makeTempDir("run-log-document-");
    const directory = logDirectory(root);
    const file = join(directory, "20261102T093000120Z-scan.json");

    mkdirSync(directory, { recursive: true });
    writeFileSync(file, JSON.stringify(legacyStructureRecord()));

    const repository = new RunLogAdapter(nodeIo());
    const read = repository.read(
      RepositoryRoot.of(root),
      runId("20261102T093000120Z-scan"),
    );

    expect(read.status).toBe("found");
    expect(
      read.status === "found"
        ? read.run.record.phases?.map((phase) => phase.phase)
        : undefined,
    ).toEqual(["extract", "describe", "sense"]);
    expect(repository.list(RepositoryRoot.of(root)).runs[0]).toMatchObject({
      entries: 3,
      failed: 0,
    });
    expect(
      validateRunRecord(JSON.parse(readFileSync(file, "utf8"))).phases?.map(
        (phase) => phase.phase,
      ),
    ).toContain("structure");
  });

  it("settling an open legacy record writes it back without its structure phase", () => {
    const root = makeTempDir("run-log-document-");
    const directory = logDirectory(root);
    const file = join(directory, "20261127T023851494Z-scan.json");
    const legacy = legacyStructureRecord();
    const [extract] = legacy.phases ?? [];

    mkdirSync(directory, { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        ...legacy,
        started: new Date(START).toISOString(),
        finished: null,
        outcome: "running",
        exit: 0,
        run_id: "run-a",
        phases: [extract, LEGACY_STRUCTURE_PHASE],
      }),
    );

    expect(
      validateRunRecord(JSON.parse(readFileSync(file, "utf8"))).phases?.map(
        (phase) => phase.phase,
      ),
    ).toEqual(["extract", "structure"]);

    new RunLogAdapter(nodeIo()).settleKilled(
      RepositoryRoot.of(root),
      killed("run-a", START),
    );

    const settled = validateRunRecord(JSON.parse(readFileSync(file, "utf8")));

    expect(settled.outcome).toBe("stopped");
    expect(settled.phases?.map((phase) => phase.phase)).toEqual(["extract"]);
  });
});

describe("Run log adapter failures", () => {
  it("record returns the failure instead of throwing", () => {
    const failing = {
      ...nodeIo(),
      writeFile: () => {
        throw new Error("disk full");
      },
    };

    expect(
      new RunLogAdapter(failing).record(
        RepositoryRoot.of(makeTempDir("run-log-record-")),
        scanAt("2026-11-02T09:30:00.100Z"),
      )?.message,
    ).toBe("disk full");
  });

  it("recent skips a file over the size cap", () => {
    const root = makeTempDir("run-log-cap-");
    const repository = new RunLogAdapter(nodeIo());

    repository.record(
      RepositoryRoot.of(root),
      scanAt("2026-11-02T09:30:00.100Z"),
    );
    writeFileSync(
      join(logDirectory(root), "20261102T093000500Z-scan.json"),
      " ".repeat(2 * 1024 * 1024 + 1),
    );

    expect(
      repository.recent(RepositoryRoot.of(root)).map((one) => one.name),
    ).toEqual(["20261102T093000100Z-scan.json"]);
  });

  it("recent fails naming a run record that does not parse and leaves it in place", () => {
    const root = makeTempDir("run-log-unparsed-");
    const repository = new RunLogAdapter(nodeIo());
    const damaged = join(logDirectory(root), "20261102T093000500Z-scan.json");

    repository.record(
      RepositoryRoot.of(root),
      scanAt("2026-11-02T09:30:00.100Z"),
    );
    writeFileSync(damaged, "{ not json");

    expect(() => repository.recent(RepositoryRoot.of(root))).toThrow(
      `${damaged} is not a run record`,
    );
    expect(readFileSync(damaged, "utf8")).toBe("{ not json");
  });
});
