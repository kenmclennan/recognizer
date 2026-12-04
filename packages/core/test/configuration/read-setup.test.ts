import { describe, expect, it } from "vitest";
import { RepositoryRoot } from "../../src/domain/shared/repository-root.value-object.js";
import {
  InvalidRequest,
  ReadSetupUseCase,
  SetupRunId,
} from "../../src/index.js";
import { ROOT, scanOfFiles, worldOf } from "./world.js";

const step = (name: string, state: string) =>
  JSON.stringify({ event: "step", step: name, state });

const languageDisplayLine = JSON.stringify({
  event: "language-display",
  names: {},
});

describe("readSetup", () => {
  it("emits the language display names once, after the survey step and before the scan", async () => {
    const world = worldOf();
    const lines: string[] = [];

    world.ports.reads = {
      ...world.ports.reads,
      languageRules: () => [
        {
          name: "typescript",
          display: "TypeScript",
          extensions: [".ts"],
          files: [],
          skip: {
            directory_names: [],
            directory_prefixes: [],
            directory_suffixes: [],
            directory_markers: [],
            file_globs: [],
          },
        },
      ],
    };

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: true,
      onLine: (line) => lines.push(line),
    });

    const named = lines.filter((line) => line.includes("language-display"));

    expect(read.status).toBe("ok");
    expect(named).toHaveLength(1);
    expect(JSON.parse(named[0] ?? "").names).toEqual(
      read.status === "ok" ? read.survey.languageDisplay() : null,
    );
    expect(JSON.parse(named[0] ?? "").names).toEqual({
      typescript: "TypeScript",
    });
    expect(lines.indexOf(named[0] ?? "")).toBe(
      lines.indexOf(step("survey", "done")) + 1,
    );
    expect(lines.indexOf(named[0] ?? "")).toBeLessThan(
      lines.indexOf(step("scan", "run")),
    );
  });

  it("holds the survey it read under the setup run it was given, and holds nothing without one", async () => {
    const world = worldOf();
    const run = SetupRunId.of("u4");

    await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
    });

    expect(world.fakes.setupSurveys.surveys.size).toBe(0);

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
      run,
    });

    expect(world.fakes.setupSurveys.find(run)).toEqual({
      held: true,
      survey: read.status === "ok" ? read.survey : null,
    });
  });

  it("the step lines arrive survey, scan, reading on an unscanned folder", async () => {
    const world = worldOf();
    const lines: string[] = [];

    world.fakes.setupScan.lines = [
      JSON.stringify({ event: "entry", phase: "extract", name: "python" }),
    ];

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: true,
      onLine: (line) => lines.push(line),
    });

    expect(read.status).toBe("ok");
    expect(lines).toEqual([
      step("survey", "run"),
      step("survey", "done"),
      languageDisplayLine,
      step("scan", "run"),
      JSON.stringify({
        event: "language",
        name: "python",
        state: "done",
        files: null,
      }),
      step("scan", "done"),
      step("reading", "run"),
      step("reading", "done"),
    ]);
    expect(world.fakes.setupScan.calls).toEqual([ROOT]);
    expect(world.fakes.surveyPlugins.requests).toHaveLength(2);
  });

  it("the step lines arrive survey, reading on a scanned folder", async () => {
    const world = worldOf();
    const lines: string[] = [];

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: true,
      scan: scanOfFiles(["a.ts"]),
      onLine: (line) => lines.push(line),
    });

    expect(read.status).toBe("ok");
    expect(lines).toEqual([
      step("survey", "run"),
      step("survey", "done"),
      languageDisplayLine,
      step("reading", "run"),
      step("reading", "done"),
    ]);
    expect(world.fakes.setupScan.calls).toEqual([]);
  });

  it("does not scan when extract is off", async () => {
    const world = worldOf();

    await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
    });

    expect(world.fakes.setupScan.calls).toEqual([]);
  });

  it("is unavailable with the reason when the scan fails", async () => {
    const world = worldOf();

    world.fakes.setupScan.outcome = { ok: false, reason: "scan broke" };

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: true,
      onLine: () => {},
    });

    expect(read.status === "unavailable" && read.failure.messages).toEqual([
      "scan broke",
    ]);
    expect(read.status === "unavailable" && read.failure.cause).toBeNull();
  });

  it("is unavailable with the invalid request as its cause when the survey cannot read the folder", async () => {
    const world = worldOf();

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of("/work/missing"),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
    });

    expect(read.status === "unavailable" && read.failure.messages).toEqual([
      "repository is not a directory: /work/missing",
    ]);
    expect(
      read.status === "unavailable" && InvalidRequest.is(read.failure.cause),
    ).toBe(true);
  });

  it("keeps each message of a survey failure apart, and the error that carried them", async () => {
    const world = worldOf();
    const refusal = new InvalidRequest(["first problem", "second problem"]);

    world.ports.reads = {
      ...world.ports.reads,
      languageRules: () => {
        throw refusal;
      },
    };

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey",
      extract: false,
      onLine: () => {},
    });

    expect(read.status === "unavailable" && read.failure.messages).toEqual([
      "first problem",
      "second problem",
    ]);
    expect(read.status === "unavailable" && read.failure.cause).toBe(refusal);
  });

  it("runs no doctor read when only the survey is asked for", async () => {
    const world = worldOf();
    const diagnose = world.ports.reads.diagnose;
    let calls = 0;

    world.ports.reads.diagnose = (root) => {
      calls += 1;

      return diagnose(root);
    };

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey",
      extract: false,
      onLine: () => {},
    });

    expect(read).toMatchObject({ status: "ok", doctor: null });
    expect(calls).toBe(1);
  });

  it("reads the doctor report when the survey and doctor are asked for", async () => {
    const world = worldOf();

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
    });

    expect(read).toMatchObject({ status: "ok", doctor: { status: "ok" } });
  });

  it("reads the doctor report as unavailable when the doctor cannot run", async () => {
    const world = worldOf();

    const diagnose = world.ports.reads.diagnose;
    let calls = 0;

    world.ports.reads.diagnose = (root) => {
      calls += 1;

      if (calls > 1) {
        throw new Error("doctor did not answer");
      }

      return diagnose(root);
    };

    const read = await new ReadSetupUseCase(world.ports).execute({
      root: RepositoryRoot.of(ROOT),
      parts: "survey-and-doctor",
      extract: false,
      onLine: () => {},
    });

    expect(read).toMatchObject({
      status: "ok",
      doctor: {
        status: "unavailable",
        reason: "doctor did not answer",
      },
    });
  });
});
