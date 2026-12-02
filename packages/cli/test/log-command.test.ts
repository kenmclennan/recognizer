import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { type Io, run } from "../src/cli.js";
import { capture, REPO } from "./helpers.js";
import {
  BIN,
  type Fake,
  type FakeOptions,
  fakeIo,
  type Program,
  PYTHON,
  ROOT,
  scanJson,
  useScannerShim,
} from "./scan-helpers.js";
import { sensorManifest } from "./support/sensor-program.js";

const DIRECTORY = `${ROOT}/.recognizer/cache/log`;

async function scanning(options: FakeOptions = {}, ...args: string[]) {
  const fake = fakeIo({
    files: { [`${ROOT}/a.py`]: "" },
    scanners: { [PYTHON]: { output: scanJson(2, 1) } },
    ...options,
  });
  const code = await run(["scan", ROOT, ...args], fake.io);

  return { fake, code, out: fake.out(), err: fake.err() };
}

async function log(fake: Fake, ...args: string[]) {
  const before = fake.out();
  const beforeErr = fake.err();
  const code = await run(["log", "--repository", ROOT, ...args], fake.io);

  return {
    code,
    out: fake.out().slice(before.length),
    err: fake.err().slice(beforeErr.length),
  };
}

function records(fake: Fake): string[] {
  return [...fake.files.keys()]
    .filter((key) => key.startsWith(`${DIRECTORY}/`))
    .sort();
}

describe("scan leaves a run record", () => {
  it("records a written and a failed language as two entries", async () => {
    const { fake, code } = await scanning({
      files: { [`${ROOT}/a.py`]: "", [`${ROOT}/b.ts`]: "" },
      scanners: {
        [PYTHON]: { output: scanJson(2, 1) },
        "recognizer-scan-typescript": { status: 3, stderr: "boom\n" },
      },
      env: { USER: "ken" },
    });
    const [file] = records(fake);
    const saved = JSON.parse(fake.files.get(file as string) as string);

    expect(code).toBe(1);
    expect(records(fake)).toHaveLength(1);
    expect(file).toMatch(/\/\d{8}T\d{9}Z-scan\.json$/);
    expect(saved.by).toBe("ken");
    expect(saved.outcome).toBe("failed");
    expect(saved.entries).toBeUndefined();
    expect(saved.phases.map((one: { phase: string }) => one.phase)).toEqual([
      "extract",
    ]);

    const extract = saved.phases[0].entries;

    expect(extract.map((one: { name: string }) => one.name)).toEqual([
      "python",
      "typescript",
    ]);
    expect(extract[0]).toMatchObject({ status: 0, outcome: "ok" });
    expect(extract[1]).toMatchObject({
      status: 3,
      outcome: "failed",
      stderr: "boom",
      reason: "scanner-failed - exit 3: boom",
    });
  });

  it("records --by", async () => {
    const { fake } = await scanning({}, "--by", "Claude");

    expect(
      JSON.parse(fake.files.get(records(fake)[0] as string) as string).by,
    ).toBe("Claude");
  });

  it("writes nothing when no language is detected", async () => {
    const { fake } = await scanning({ files: { [`${ROOT}/readme.md`]: "" } });

    expect(records(fake)).toEqual([]);
  });

  it("writes nothing and creates no directory on a usage error", async () => {
    const { fake, code } = await scanning({}, "--by", " ");

    expect(code).toBe(2);
    expect(records(fake)).toEqual([]);
  });

  it("warns on stderr and keeps stdout and the exit code when the record cannot be written", async () => {
    const plain = await scanning();
    const fake = fakeIo({
      files: { [`${ROOT}/a.py`]: "" },
      scanners: { [PYTHON]: { output: scanJson(2, 1) } },
    });
    const broken = {
      ...fake.io,
      writeFile: (path: string, content: string) => {
        if (path.includes("/cache/log/")) {
          throw new Error("disk full");
        }

        fake.io.writeFile(path, content);
      },
    };
    const code = await run(["scan", ROOT], broken);

    expect(code).toBe(plain.code);
    expect(fake.out()).toBe(plain.out);
    expect(fake.err()).toBe(`could not write run log: disk full\n`);
  });

  it("leaves one scan record when a stale cache is rescanned by another command", async () => {
    const fake = fakeIo({
      files: { [`${ROOT}/a.py`]: "" },
      scanners: { [PYTHON]: { output: scanJson(2, 1) } },
    });

    await run(["modules", "--repository", ROOT], fake.io);

    expect(records(fake)).toHaveLength(1);
    expect(records(fake)[0]).toMatch(/-scan\.json$/);
  });
});

describe("recognizer log", () => {
  async function twoRuns() {
    const fake = fakeIo({
      files: { [`${ROOT}/a.py`]: "", [`${ROOT}/b.ts`]: "" },
      scanners: {
        [PYTHON]: { output: scanJson(2, 1) },
        "recognizer-scan-typescript": { status: 3, stderr: "boom\n" },
      },
    });

    await run(["scan", ROOT], fake.io);
    await run(["scan", ROOT, "--by", "Claude"], fake.io);

    return fake;
  }

  it("lists runs newest first, one per line", async () => {
    const fake = await twoRuns();
    const result = await log(fake);
    const lines = result.out.trimEnd().split("\n");

    expect(result.code).toBe(0);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(
      /^\d{8}T\d{9}Z-scan {2}scan {2}\S+ {2}failed {2}1 ok, 1 failed$/,
    );
    expect((lines[0] as string) > (lines[1] as string)).toBe(true);
  });

  it("prints the newest run in full with --last and one run by id", async () => {
    const fake = await twoRuns();
    const last = await log(fake, "--last");
    const id = (
      last.out.match(/^id: (\S+)$/m) as RegExpMatchArray
    )[1] as string;

    expect(last.out).toContain("by: Claude");
    expect(last.out).toContain("typescript  failed  exit 3");
    expect(last.out).toContain("  reason: scanner-failed - exit 3: boom");
    expect(last.out).toContain("    boom");
    expect((await log(fake, id)).out).toBe(last.out);
  });

  it("prints one heading per phase for a phased record and none for a legacy one", async () => {
    const fake = fakeIo({
      files: { [`${ROOT}/a.py`]: "" },
      scanners: { [PYTHON]: { output: scanJson(2, 1) } },
    });

    await run(["scan", ROOT], fake.io);

    const phased = (await log(fake, "--last")).out;

    expect(phased).toMatch(/^extract$/m);
    expect(phased).toContain("python  ok  exit 0");
    expect(phased).not.toMatch(/^describe$/m);

    const legacy = JSON.parse(
      readFileSync(
        join(REPO, "schema/log-examples/valid/scan-ok.json"),
        "utf8",
      ),
    );

    fake.files.set(
      `${DIRECTORY}/20990101T000000000Z-scan.json`,
      JSON.stringify(legacy),
    );

    const flat = (await log(fake, "20990101T000000000Z-scan")).out;

    expect(flat).toContain("python  ok  exit 0");
    expect(flat).not.toMatch(/^extract$/m);

    fake.files.set(
      `${DIRECTORY}/20990102T000000000Z-scan.json`,
      readFileSync(
        join(REPO, "schema/log-examples/valid/scan-phases-measure.json"),
        "utf8",
      ),
    );

    const measured = (await log(fake, "20990102T000000000Z-scan")).out;

    expect(measured).toMatch(/^measure$/m);
    expect(measured).toContain("coverage  ok  exit 0");
  });

  it("prints json for the list, --last and an id", async () => {
    const fake = await twoRuns();
    const listed = JSON.parse((await log(fake, "--json")).out);
    const last = JSON.parse((await log(fake, "--last", "--json")).out);
    const one = JSON.parse((await log(fake, listed.runs[1].id, "--json")).out);

    expect(listed.runs).toHaveLength(2);
    expect(listed.runs[0]).toMatchObject({
      kind: "scan",
      entries: 2,
      failed: 1,
    });
    expect(last.id).toBe(listed.runs[0].id);
    expect(one.id).toBe(listed.runs[1].id);
    expect(last.phases[0].entries).toHaveLength(2);
  });

  it("filters by kind", async () => {
    const fake = await twoRuns();

    expect((await log(fake, "--kind", "describe")).out).toBe(
      "no runs recorded\n",
    );
    expect(
      JSON.parse((await log(fake, "--kind", "scan", "--json")).out).runs,
    ).toHaveLength(2);
  });

  it("answers an empty list with exit 0 and --last with exit 2", async () => {
    const fake = fakeIo();

    expect(await log(fake)).toMatchObject({
      code: 0,
      out: "no runs recorded\n",
    });
    expect(await log(fake, "--last")).toMatchObject({
      code: 2,
      err: "no runs recorded\n",
    });
  });

  it("refuses bad ids, conflicting options and an unknown kind", async () => {
    const fake = await twoRuns();

    expect((await log(fake, "../x")).code).toBe(2);
    expect((await log(fake, "20200101T000000000Z-scan")).err).toContain(
      "no such run",
    );
    expect((await log(fake, "--last", "20200101T000000000Z-scan")).code).toBe(
      2,
    );
    expect((await log(fake, "a", "b")).code).toBe(2);
    expect(
      (await log(fake, "--kind", "scan", "20200101T000000000Z-scan")).code,
    ).toBe(2);
    expect((await log(fake, "--kind", "audit")).code).toBe(2);
  });

  it("names a skipped file on stderr and still lists the rest", async () => {
    const fake = await twoRuns();

    fake.files.set(`${DIRECTORY}/20990101T000000000Z-sense.json`, "nope");

    const result = await log(fake);

    expect(result.code).toBe(0);
    expect(result.err).toContain("skipped 20990101T000000000Z-sense:");
    expect(result.out.trimEnd().split("\n")).toHaveLength(2);
  });

  describe("a stopped record", () => {
    const example = (name: string) =>
      readFileSync(join(REPO, "schema/log-examples/valid", name), "utf8");

    function seeded(...names: string[]) {
      const fake = fakeIo();

      names.forEach((name, at) => {
        fake.files.set(
          `${DIRECTORY}/2026111${at}T090000000Z-scan.json`,
          example(name),
        );
      });

      return fake;
    }

    it("a_stopped_record_lists_and_prints_stopped", async () => {
      const fake = seeded("scan-phases-stopped.json");
      const listed = await log(fake);
      const last = await log(fake, "--last");

      expect(listed.out.trimEnd().split("\n")).toHaveLength(1);
      expect(listed.out).toMatch(/ {2}stopped {2}/);
      expect(last.out).toContain("outcome: stopped (exit 1)");
      expect(last.out).toContain("finished: 2026-11-10T09:00:12.000Z");
      expect(last.out).not.toContain("no finish recorded");
    });

    it("a_running_record_still_prints_stopped", async () => {
      const fake = seeded("scan-phases-running.json");
      const listed = await log(fake);
      const last = await log(fake, "--last");

      expect(listed.out).toMatch(/ {2}stopped {2}/);
      expect(last.out).toContain("stopped: no finish recorded");
    });

    it("lists_each_outcome_with_its_own_word", async () => {
      const fake = seeded(
        "scan-phases-ok.json",
        "scan-phases-sense-failed.json",
        "scan-phases-stopped.json",
        "scan-phases-running.json",
      );
      const lines = (await log(fake)).out.trimEnd().split("\n");

      expect(lines).toHaveLength(4);
      expect(lines.map((line) => line.split(/ {2}/)[3]).sort()).toEqual([
        "failed",
        "ok",
        "stopped",
        "stopped",
      ]);
    });
  });

  it("a legacy record's structure_ms is left out of --json", async () => {
    const fake = fakeIo();

    fake.files.set(
      `${DIRECTORY}/20261102T090000000Z-scan.json`,
      readFileSync(
        join(REPO, "schema/log-examples/valid/scan-phases-timed.json"),
        "utf8",
      ),
    );

    const result = await log(fake, "--last", "--json");
    const parsed = JSON.parse(result.out);

    expect(result.code).toBe(0);
    expect(parsed.phases.map((one: { phase: string }) => one.phase)).toEqual([
      "extract",
      "describe",
      "sense",
    ]);
    expect(parsed).not.toHaveProperty("structure_ms");
  });

  it("a legacy record's structure phase is left out of the full text and --json", async () => {
    const fake = fakeIo();
    const original = JSON.parse(
      readFileSync(
        join(REPO, "schema/log-examples/valid/scan-phases-ok.json"),
        "utf8",
      ),
    );
    const [extract, ...rest] = original.phases;
    const seeded = JSON.stringify({
      ...original,
      phases: [
        extract,
        {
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
        },
        ...rest,
      ],
    });

    expect(seeded).toContain('"structure"');

    fake.files.set(`${DIRECTORY}/20261102T090000000Z-scan.json`, seeded);

    const json = await log(fake, "--last", "--json");

    expect(
      JSON.parse(json.out).phases.map((one: { phase: string }) => one.phase),
    ).toEqual(["extract", "describe", "sense"]);

    const full = (await log(fake, "--last")).out;

    expect(full).toMatch(/^extract$/m);
    expect(full).toMatch(/^describe$/m);
    expect(full).toMatch(/^sense$/m);
    expect(full).not.toMatch(/^structure$/m);
    expect((await log(fake)).out.trimEnd()).toMatch(/3 ok, 0 failed$/);
  });

  it("writes no record and never scans", async () => {
    const fake = await twoRuns();
    const before = records(fake).length;
    const calls = fake.calls.length;

    await log(fake);
    await log(fake, "--last");

    expect(records(fake)).toHaveLength(before);
    expect(fake.calls).toHaveLength(calls);
  });

  it("marks a truncated stderr", async () => {
    const fake = fakeIo({
      files: { [`${ROOT}/a.py`]: "" },
      scanners: { [PYTHON]: { status: 1, stderr: "e".repeat(9000) } },
    });

    await run(["scan", ROOT], fake.io);

    const out = (await log(fake, "--last")).out;

    expect(out).toContain("(stderr cut to the last 8192 characters)");
  });
});

describe("sense and measure", () => {
  const COMMIT = "abc123";
  const OUTPUT = (argv: string[]) => argv[argv.indexOf("--output") + 1];

  function sensorScript(
    name: string,
    stderr: string,
    content: string,
  ): Program {
    return (argv, files) => {
      if (argv[0] === "manifest") {
        return { stdout: sensorManifest(name) };
      }

      files.set(OUTPUT(argv) as string, content);

      return stderr === "" ? undefined : { stderr };
    };
  }

  function document(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
      findings_version: 1,
      sensor: { name: "fake-sensor", version: "1" },
      commit: COMMIT,
      modified: false,
      settings: {},
      findings: [],
      ...overrides,
    });
  }

  async function sensing(content: string, ...args: string[]) {
    const fake = fakeIo({
      commit: COMMIT,
      files: { [`${ROOT}/a.py`]: "" },
      scanners: { [PYTHON]: { output: scanJson(2, 1) } },
      onPath: ["recognizer-sense-fake-sensor", "recognizer-sense-other"],
      programs: {
        "recognizer-sense-fake-sensor": sensorScript(
          "fake-sensor",
          "",
          content,
        ),
        "recognizer-sense-other": sensorScript("other", "chatty\n", content),
      },
    });
    const code = await run(["scan", ROOT, "--sense", ...args], fake.io);

    return { fake, code };
  }

  it("records a sensor that exits 0 with invalid findings as failed", async () => {
    const { fake, code } = await sensing(
      document({ commit: "zzz" }),
      "fake-sensor",
      "--by",
      "Claude",
    );
    const saved = JSON.parse(
      fake.files.get(records(fake)[0] as string) as string,
    );

    expect(code).toBe(1);
    expect(saved.kind).toBe("scan");
    expect(saved.by).toBe("Claude");
    expect(saved.phases.map((one: { phase: string }) => one.phase)).toEqual([
      "extract",
      "sense",
    ]);

    const sensed = saved.phases.find(
      (one: { phase: string }) => one.phase === "sense",
    ).entries;

    expect(sensed).toHaveLength(1);
    expect(sensed[0]).toMatchObject({
      name: "fake-sensor",
      status: 0,
      outcome: "failed",
      command: [
        `${BIN}/recognizer-sense-fake-sensor`,
        "run",
        "--repository",
        ROOT,
        "--commit",
        COMMIT,
        "--output",
        `${ROOT}/.recognizer/cache/findings/fake-sensor.json.tmp`,
        "--settings",
        "{}",
      ],
    });
    expect(sensed[0].reason).toContain("findings commit zzz");
  });

  it("selects the named sensors and records one entry per sensor", async () => {
    const { fake } = await sensing(document(), "other", "--json");
    const saved = JSON.parse(
      fake.files.get(records(fake)[0] as string) as string,
    );
    const sensed = saved.phases.find(
      (one: { phase: string }) => one.phase === "sense",
    ).entries;

    expect(sensed.map((one: { name: string }) => one.name)).toEqual(["other"]);
    expect(sensed[0].stderr).toBe("chatty");
  });

  it("writes nothing on bad input", async () => {
    const { fake, code } = await sensing(document(), "nope");

    expect(code).toBe(2);
    expect(records(fake)).toEqual([]);
    expect((await sensing(document(), "--by", "")).code).toBe(2);
  });
});

describe("a scan record from the real run", () => {
  it("is read back by log --json after a stubbed scan of the python sample", async () => {
    const root = makeTempDir("recognizer-log-");
    const restorePath = useScannerShim("python");

    cpSync(join(REPO, "fixtures/python/sample"), root, { recursive: true });

    const out = capture();
    const real = out.io.runAsync;
    const io: Io = {
      ...out.io,
      runAsync: (command, args, options) => {
        if (!command.endsWith(PYTHON)) {
          return real(command, args, options);
        }

        writeFileSync(
          args[args.indexOf("--output") + 1] as string,
          scanJson(2, 1),
        );

        return {
          result: Promise.resolve({
            started: true,
            status: 0,
            stdout: "",
            stderr: "",
          }),
          kill: () => {},
        };
      },
    };

    try {
      expect(await run(["scan", root], io)).toBe(0);
      expect(await run(["log", "--json", "--repository", root], io)).toBe(0);
    } finally {
      restorePath();
    }

    const listed = JSON.parse(
      out.out().slice(out.out().indexOf('{\n  "runs"')),
    );

    expect(listed.runs).toHaveLength(1);
    expect(listed.runs[0]).toMatchObject({
      kind: "scan",
      entries: 1,
      failed: 0,
    });
  });
});
