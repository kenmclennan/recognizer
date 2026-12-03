import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  RepositoryRoot,
  RUN_LOG_KEEP,
  type RunEntry,
  RunId,
  type RunKind,
  type RunRead,
  type RunRecord,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { RunLogAdapter } from "../src/adapters/filesystem/run-log-adapter.js";
import {
  logDirectory,
  openPhasedRunLog,
  openRunLog,
  runLogRelativePath,
} from "../src/adapters/filesystem/run-log-files.js";
import type { Io } from "../src/cli.js";
import { validateRunRecord } from "../src/log-document.js";
import { REPO } from "./helpers.js";
import { fakeIo, ROOT } from "./scan-helpers.js";

const DIRECTORY = `${ROOT}/.recognizer/cache/log`;
const EXAMPLES = join(REPO, "schema/log-examples");

function entry(changes: Partial<RunEntry> = {}): RunEntry {
  return {
    name: "python",
    command: ["recognizer-scan-python"],
    status: 0,
    outcome: "ok",
    duration_ms: 5,
    stderr: "",
    ...changes,
  };
}

function record(
  started = "2026-11-02T09:30:00.120Z",
  kind: RunKind = "scan",
  entries: RunEntry[] = [entry()],
): RunRecord {
  return {
    log_version: 1,
    kind,
    started,
    finished: "2026-11-02T09:30:01.000Z",
    by: "ken",
    arguments: [],
    outcome: entries.some((one) => one.outcome === "failed") ? "failed" : "ok",
    exit: entries.some((one) => one.outcome === "failed") ? 1 : 0,
    entries,
  };
}

function writeRunLog(io: Io, root: string, written: RunRecord): string | null {
  return (
    new RunLogAdapter(io).record(RepositoryRoot.of(root), written)?.message ??
    null
  );
}

function listRuns(io: Io, root: string, kind?: RunKind) {
  return new RunLogAdapter(io).list(RepositoryRoot.of(root), kind);
}

function readRun(io: Io, root: string, id: string): RunRead {
  const runId = RunId.parse(id);

  return runId === null
    ? { status: "not-an-id" }
    : new RunLogAdapter(io).read(RepositoryRoot.of(root), runId);
}

function foundRecord(read: RunRead | null): RunRecord | undefined {
  return read?.status === "found" ? read.run.record : undefined;
}

function latestRun(io: Io, root: string, kind?: RunKind): RunRecord | null {
  const read = new RunLogAdapter(io).latest(RepositoryRoot.of(root), kind);

  return read === null ? null : (foundRecord(read) ?? null);
}

function names(fake: ReturnType<typeof fakeIo>): string[] {
  return fake.io
    .readDir(DIRECTORY)
    .map((one) => one.name)
    .sort();
}

describe("writeRunLog and readRun", () => {
  it("round-trips a record under a stamped name", () => {
    const fake = fakeIo();
    const written = record("2026-11-02T09:30:00.120Z", "describe");

    expect(writeRunLog(fake.io, ROOT, written)).toBeNull();
    expect(names(fake)).toEqual(["20261102T093000120Z-describe.json"]);
    expect(readRun(fake.io, ROOT, "20261102T093000120Z-describe")).toEqual({
      status: "found",
      run: { id: "20261102T093000120Z-describe", record: written },
    });
    expect(fake.renames).toHaveLength(1);
  });

  it("advances the stamp when two runs start in the same millisecond", () => {
    const fake = fakeIo();

    writeRunLog(fake.io, ROOT, record());
    writeRunLog(fake.io, ROOT, record());

    expect(names(fake)).toEqual([
      "20261102T093000120Z-scan.json",
      "20261102T093000121Z-scan.json",
    ]);
    expect(
      foundRecord(readRun(fake.io, ROOT, "20261102T093000121Z-scan"))?.started,
    ).toBe("2026-11-02T09:30:00.120Z");
  });

  it("keeps the newest fifty and leaves other files alone", () => {
    const fake = fakeIo({ files: { [`${DIRECTORY}/notes.txt`]: "mine" } });

    for (let index = 0; index <= RUN_LOG_KEEP; index += 1) {
      const started = new Date(
        Date.UTC(2026, 10, 2, 9, 0, index),
      ).toISOString();

      writeRunLog(fake.io, ROOT, record(started));
    }

    const kept = names(fake);

    expect(kept).toHaveLength(RUN_LOG_KEEP + 1);
    expect(kept).toContain("notes.txt");
    expect(kept).not.toContain("20261102T090000000Z-scan.json");
    expect(kept).toContain("20261102T090050000Z-scan.json");
  });

  it("returns a message and does not throw when the write fails", () => {
    const fake = fakeIo();
    const failing = {
      ...fake.io,
      writeFile: () => {
        throw new Error("disk full");
      },
    };

    expect(writeRunLog(failing, ROOT, record())).toBe("disk full");
  });

  it("refuses a path-like id before touching the filesystem", () => {
    const fake = fakeIo();

    expect(readRun(fake.io, ROOT, "../x")).toEqual({ status: "not-an-id" });
    expect(fake.readDirCalls()).toBe(0);
  });

  it("refuses a missing run and an invalid one", () => {
    const fake = fakeIo({
      files: { [`${DIRECTORY}/20261102T093000120Z-scan.json`]: '{"a":1}' },
    });

    expect(readRun(fake.io, ROOT, "20261102T093000121Z-scan")).toEqual({
      status: "missing",
    });
    expect(readRun(fake.io, ROOT, "20261102T093000120Z-scan").status).toBe(
      "invalid",
    );
  });
});

describe("listRuns", () => {
  it("lists newest first, filters by kind and reports an invalid file as skipped", () => {
    const fake = fakeIo({
      files: { [`${DIRECTORY}/20261102T093000500Z-sense.json`]: "not json" },
    });

    writeRunLog(fake.io, ROOT, record("2026-11-02T09:30:00.100Z", "scan"));
    writeRunLog(fake.io, ROOT, record("2026-11-02T09:30:00.300Z", "describe"));

    const all = listRuns(fake.io, ROOT);

    expect(all.runs.map((run) => run.id)).toEqual([
      "20261102T093000300Z-describe",
      "20261102T093000100Z-scan",
    ]);
    expect(all.skipped.map((one) => one.id)).toEqual([
      "20261102T093000500Z-sense",
    ]);
    expect(listRuns(fake.io, ROOT, "scan").runs).toHaveLength(1);
    expect(latestRun(fake.io, ROOT)?.kind).toBe("describe");
    expect(latestRun(fake.io, ROOT, "sense")).toBeNull();
  });

  it("counts failed entries in the summary", () => {
    const fake = fakeIo();

    writeRunLog(
      fake.io,
      ROOT,
      record("2026-11-02T09:30:00.100Z", "scan", [
        entry(),
        entry({
          name: "typescript",
          outcome: "failed",
          status: 1,
          reason: "x",
        }),
      ]),
    );

    expect(listRuns(fake.io, ROOT).runs[0]).toMatchObject({
      outcome: "failed",
      entries: 2,
      failed: 1,
    });
  });

  it("lists nothing when the directory does not exist", () => {
    expect(listRuns(fakeIo().io, ROOT)).toEqual({ runs: [], skipped: [] });
  });
});

describe("a phased scan record", () => {
  function phased(): RunRecord {
    return {
      ...record(),
      outcome: "failed",
      exit: 1,
      entries: undefined,
      phases: [
        { phase: "extract", entries: [entry()] },
        {
          phase: "sense",
          entries: [
            entry({ name: "gaps", outcome: "failed", status: 1, reason: "x" }),
            entry({ name: "other" }),
          ],
        },
      ],
    };
  }

  it("a_phased_log_opened_with_a_run_id_keeps_it_through_every_rewrite", () => {
    const fake = fakeIo();
    const log = openPhasedRunLog(
      fake.io,
      ROOT,
      Date.parse("2026-11-02T09:30:00.120Z"),
      "tester",
      ["scan"],
      "run-7",
    );
    const read = () =>
      validateRunRecord(
        JSON.parse(
          fake.io.readFile(
            `${DIRECTORY}/${names(fake).find((name) => name.endsWith("-scan.json"))}`,
          ),
        ),
      );

    expect(read().run_id).toBe("run-7");

    log.update([]);

    expect(read().run_id).toBe("run-7");

    log.finish([{ phase: "extract", entries: [entry()] }]);

    expect(read().run_id).toBe("run-7");
    expect(read().outcome).toBe("ok");
  });

  it("a_phased_log_opened_without_a_run_id_writes_none", () => {
    const fake = fakeIo();

    openPhasedRunLog(
      fake.io,
      ROOT,
      Date.parse("2026-11-02T09:30:00.120Z"),
      "tester",
      ["scan"],
    );

    const file = names(fake).find((name) => name.endsWith("-scan.json"));

    expect(file).toBeDefined();
    expect(
      JSON.parse(fake.io.readFile(`${DIRECTORY}/${file}`)),
    ).not.toHaveProperty("run_id");
  });

  it("sums entries and failures across phases in the summary", () => {
    const fake = fakeIo();
    const written = JSON.parse(JSON.stringify(phased()));

    writeRunLog(fake.io, ROOT, written);

    expect(listRuns(fake.io, ROOT).runs[0]).toMatchObject({
      kind: "scan",
      entries: 3,
      failed: 1,
    });
    expect(latestRun(fake.io, ROOT, "scan")?.phases).toHaveLength(2);
  });

  it("validates, and so does a legacy flat scan and a legacy sense record", () => {
    expect(() =>
      validateRunRecord(JSON.parse(JSON.stringify(phased()))),
    ).not.toThrow();
    expect(() => validateRunRecord(record())).not.toThrow();
    expect(() => validateRunRecord(record(undefined, "sense"))).not.toThrow();
  });

  it("refuses phases on a describe record and an empty finished ok phase list", () => {
    const describing = JSON.parse(JSON.stringify(phased()));

    describing.kind = "describe";

    expect(() => validateRunRecord(describing)).toThrow();

    const empty = JSON.parse(JSON.stringify(phased()));

    empty.phases = [];

    expect(() => validateRunRecord(empty)).not.toThrow();

    empty.outcome = "ok";
    empty.exit = 0;

    expect(() => validateRunRecord(empty)).toThrow();
  });
});

describe("a stopped scan record", () => {
  const example = (folder: string, name: string) =>
    JSON.parse(readFileSync(join(EXAMPLES, folder, name), "utf8"));

  it("a_stopped_record_validates", () => {
    const value = example("valid", "scan-phases-stopped.json");

    expect(value.outcome).toBe("stopped");
    expect(typeof value.finished).toBe("string");
    expect(value.exit).toBe(1);
    expect(() => validateRunRecord(value)).not.toThrow();
  });

  it("a_stopped_record_without_finished_is_invalid", () => {
    const value = example("valid", "scan-phases-stopped.json");

    value.finished = null;

    expect(() => validateRunRecord(value)).toThrow();
    expect(() =>
      validateRunRecord(example("invalid", "stopped-without-finished.json")),
    ).toThrow();
  });

  it("an_old_failed_record_with_a_stopped_entry_still_reads_failed", () => {
    const value = example("valid", "scan-phases-killed-failed.json");
    const fake = fakeIo();

    expect(value.outcome).toBe("failed");
    expect(value.phases[0].entries[0].outcome).toBe("stopped");
    expect(() => validateRunRecord(value)).not.toThrow();

    writeRunLog(fake.io, ROOT, value);

    const read = latestRun(fake.io, ROOT, "scan");

    expect(read?.outcome).toBe("failed");
    expect(listRuns(fake.io, ROOT).runs[0]?.outcome).toBe("failed");
  });

  it("a_record_left_running_still_reads", () => {
    expect(() =>
      validateRunRecord(example("valid", "scan-phases-running.json")),
    ).not.toThrow();
  });

  it("stop_finishes_a_phased_log_as_stopped", () => {
    const fake = fakeIo();
    const open = openPhasedRunLog(fake.io, ROOT, Date.now(), "ken", ["scan"]);

    open.update([{ phase: "extract", entries: [entry()] }]);
    open.stop([{ phase: "extract", entries: [entry()] }]);

    const read = latestRun(fake.io, ROOT, "scan");

    expect(names(fake)).toHaveLength(1);
    expect(read).toMatchObject({ outcome: "stopped", exit: 1 });
    expect(typeof read?.finished).toBe("string");
    expect(read?.phases).toHaveLength(1);
  });
});

describe("the clock", () => {
  function countingIo() {
    const fake = fakeIo();
    let reads = 0;
    const io = {
      ...fake.io,
      now: () => {
        reads += 1;

        return Date.parse("2026-11-02T09:30:00.120Z") + reads * 1000;
      },
    };

    return { io, reads: () => reads };
  }

  it("is read once by a phased log from open through update to finish", () => {
    const counted = countingIo();
    const log = openPhasedRunLog(counted.io, ROOT, Date.now(), "ken", ["scan"]);

    log.update([{ phase: "extract", entries: [entry()] }]);

    expect(counted.reads()).toBe(0);

    log.finish([{ phase: "extract", entries: [entry()] }]);

    expect(counted.reads()).toBe(1);
  });

  it("is read once by a run log from open through update to stop", () => {
    const counted = countingIo();
    const log = openRunLog(counted.io, ROOT, "describe", Date.now(), "ken", [
      "describe",
    ]);

    log.update([entry()]);

    expect(counted.reads()).toBe(0);

    log.stop([entry()]);

    expect(counted.reads()).toBe(1);
  });
});

describe("a stopped describe record", () => {
  it("stop_finishes_a_describe_log_as_stopped", () => {
    const fake = fakeIo();
    const open = openRunLog(fake.io, ROOT, "describe", Date.now(), "ken", [
      "describe",
    ]);

    open.update([entry()]);
    open.stop([entry()]);

    const read = latestRun(fake.io, ROOT, "describe");

    expect(names(fake)).toHaveLength(1);
    expect(read).toMatchObject({ outcome: "stopped", exit: 1 });
    expect(typeof read?.finished).toBe("string");
  });
});

describe("log schema examples", () => {
  it("shares the diagnosis definition with the findings schema", () => {
    const findings = JSON.parse(
      readFileSync(join(REPO, "schema/findings.schema.json"), "utf8"),
    );
    const log = JSON.parse(
      readFileSync(join(REPO, "schema/log.schema.json"), "utf8"),
    );

    expect(log.$defs.entry.properties.diagnosis).toEqual(
      findings.$defs.diagnosis,
    );
  });

  it("a finished failed describe record may hold no entries and an ok one may not", () => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid", "describe-failed.json"), "utf8"),
    );

    value.entries = [];

    expect(() => validateRunRecord(value)).not.toThrow();

    value.outcome = "ok";
    value.exit = 0;

    expect(() => validateRunRecord(value)).toThrow();
  });

  it("holds the expected count of valid examples", () => {
    expect(readdirSync(join(EXAMPLES, "valid"))).toHaveLength(22);
  });

  it.each(readdirSync(join(EXAMPLES, "valid")))("accepts %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid", file), "utf8"),
    );

    expect(() => validateRunRecord(value)).not.toThrow();
  });

  it.each(readdirSync(join(EXAMPLES, "invalid")))("rejects %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "invalid", file), "utf8"),
    );

    expect(() => validateRunRecord(value)).toThrow();
  });
});

describe("runLogRelativePath", () => {
  it("names the record under the cache log folder", () => {
    expect(runLogRelativePath("x-scan")).toBe(
      ".recognizer/cache/log/x-scan.json",
    );
  });

  it("joins onto the repository to the same file as the log directory", () => {
    expect(join("/repo", runLogRelativePath("x-scan"))).toBe(
      join(logDirectory("/repo"), "x-scan.json"),
    );
  });
});
