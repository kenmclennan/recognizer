import { Rehearsal } from "@recognizer/core";
import {
  type ApplyEvent,
  buildChanges,
  type DoctorReport,
  type PlannedChange,
  type RecommendationWire,
  type SetupChoices,
  type SurveyWire,
  SurveyWireMapping,
  type TryEvent,
} from "recognizer";
import loom from "../../../schema/setup-survey-examples/valid/loom.json";
import type { SetupModalDeps } from "../src/setup-modal-view";
import type {
  ApplyResultEvent,
  DoctorRead,
  RecommendRead,
  SetupPort,
  SetupPreview,
  SetupSurveyRead,
  TryResultEvent,
} from "../src/setup-port";
import type { SetupLine } from "../src/setup-progress";
import { SetupRunFactory } from "./setup-run-factory";

const runs = new SetupRunFactory();

export type FakeSetup = SetupPort & {
  surveyRead: SetupSurveyRead;
  recommendation: RecommendRead;
  progress: string[];
  failAt: number | null;
  notReady: Record<string, string>;
  notReadyOutput: Record<string, string>;
  calls: string[];
  recommendedRuns: string[];
  applied: SetupChoices[];
  tried: SetupChoices[];
  previewed: { run: string; choices: SetupChoices }[];
  holdPreview: Promise<void> | null;
  previewFailure: string | null;
  gate: Promise<void> | null;
  surveyLines: (SetupLine | Promise<void>)[];
  holdAfterCommand: Promise<void> | null;
  holdDoctor: Promise<void> | null;
  stopped: number;
  applyDoctor?: DoctorReport | null;
  doneOutput?: string;
};

export const CLEAN_REPORT: DoctorReport = {
  repository: "/repo",
  ok: true,
  problems: 0,
  warnings: 0,
  areas: [],
};

export const CLEAN_DOCTOR: DoctorRead = { status: "ok", report: CLEAN_REPORT };

export const LOOM_SURVEY = loom as unknown as SurveyWire;

export const RECOMMENDATION: RecommendationWire = {
  entries: [
    {
      kind: "ignore",
      globs: ["**/*.test.ts", "scripts/**"],
      why: "Tests import the code they test, and scripts import nothing of the app's.",
      based_on: "14 test files",
    },
    {
      kind: "entry",
      paths: ["app/src/main.tsx"],
      why: "Nothing imports an entry point: the runtime starts it.",
      based_on: "app/index.html loads main.tsx",
    },
    {
      kind: "forbid",
      from: ["engine/src/application/"],
      to: ["engine/src/adapters/"],
      both: false,
      why: "Application code is written against its own interfaces.",
      based_on: "generate-scene.ts imports only application/ports",
      today: {
        count: 1,
        example: "application/ports/config.ts imports adapters/model/strip.ts",
      },
    },
    {
      kind: "forbid",
      from: ["engine/src/adapters/model/"],
      to: ["engine/src/adapters/story/"],
      both: true,
      why: "One adapter calling another couples two outside things together.",
      based_on:
        "adapters/model and adapters/story import nothing from each other",
      today: { count: 0, example: null },
    },
  ],
  dropped: [
    {
      index: 4,
      kind: "forbid",
      summary: "app/ must not import engine/",
      reason: "the policy already holds this rule",
    },
  ],
};

export function fakeSetup(options: Partial<FakeSetup> = {}): FakeSetup {
  let release: (() => void) | null = null;

  const fake: FakeSetup = {
    surveyRead: runs.read(LOOM_SURVEY, CLEAN_DOCTOR),
    recommendation: {
      status: "proposal",
      output: RECOMMENDATION,
      costUsd: null,
      durationMs: null,
      denials: 0,
    },
    progress: [],
    failAt: null,
    notReady: {},
    notReadyOutput: {},
    calls: [],
    recommendedRuns: [],
    applied: [],
    tried: [],
    previewed: [],
    holdPreview: null,
    previewFailure: null,
    gate: null,
    surveyLines: [],
    holdAfterCommand: null,
    holdDoctor: null,
    stopped: 0,
    ...options,
    async survey(extract, onLine) {
      fake.calls.push(extract ? "survey+extract" : "survey");

      for (const line of fake.surveyLines) {
        if (line instanceof Promise) {
          await line;
        } else {
          onLine(line);
        }
      }

      return fake.surveyRead;
    },
    async recommend(run, onLine) {
      fake.calls.push("recommend");
      fake.recommendedRuns.push(run);

      for (const line of fake.progress) {
        onLine(line);
      }

      if (fake.gate !== null) {
        const stopped = new Promise<void>((resolve) => {
          release = resolve;
        });

        await Promise.race([fake.gate, stopped]);

        if (fake.stopped > 0) {
          return { status: "cancelled" };
        }
      }

      return fake.recommendation;
    },
    async apply(choices, onEvent): Promise<ApplyResultEvent> {
      fake.calls.push("apply");
      fake.applied.push(choices);

      const survey = surveyOf(fake);
      const changes = buildChanges(survey, choices).changes;
      const ok = await run(fake, changes, onEvent, undefined, onEvent);

      if (ok) {
        onEvent({ event: "doctor", state: "running" });

        if (fake.holdDoctor !== null) {
          await fake.holdDoctor;
        }

        onEvent({ event: "doctor", state: "done" });
      }

      return {
        event: "result",
        ok,
        doctor: ok
          ? fake.applyDoctor === undefined
            ? CLEAN_REPORT
            : fake.applyDoctor
          : null,
      };
    },
    async tryRunners(choices, onEvent): Promise<TryResultEvent> {
      fake.calls.push("try");
      fake.tried.push(choices);

      const survey = surveyOf(fake);
      const changes = buildChanges(survey, choices).changes.filter(
        (change) =>
          change.id.startsWith("tool-") ||
          change.id.startsWith("tests-") ||
          change.id.startsWith("plugin-"),
      );
      const ran = await run(fake, changes, onEvent, (undo) => {
        const names = changes
          .filter((change) => change.id.startsWith("tests-"))
          .map((change) => change.id.slice("tests-".length));

        for (const runner of survey.runners) {
          if (names.includes(runner.name)) {
            onEvent({
              event: "runner",
              name: runner.name,
              ready: fake.notReady[runner.name] === undefined,
              detail: fake.notReady[runner.name] ?? "",
              output:
                fake.notReady[runner.name] === undefined
                  ? ""
                  : (fake.notReadyOutput[runner.name] ?? ""),
            });
          }
        }

        undo();
      });

      return {
        event: "result",
        ok: ran && Object.keys(fake.notReady).length === 0,
      };
    },
    async preview(run, choices): Promise<SetupPreview> {
      fake.previewed.push({ run, choices });

      if (fake.holdPreview !== null) {
        await fake.holdPreview;
      }

      if (fake.previewFailure !== null) {
        throw new Error(fake.previewFailure);
      }

      const survey = surveyOf(fake);
      const { changes, dropped } = buildChanges(survey, choices);

      return {
        changes,
        dropped,
        rehearsal: Rehearsal.of(
          SurveyWireMapping.read(survey).survey(),
        ).changes(changes),
      };
    },
    async stop() {
      fake.calls.push("setup.stop");
      fake.stopped += 1;
      release?.();
    },
  };

  return fake;
}

function surveyOf(fake: FakeSetup): SurveyWire {
  return fake.surveyRead.status === "ok" ? fake.surveyRead.survey : LOOM_SURVEY;
}

async function run(
  fake: FakeSetup,
  changes: PlannedChange[],
  onEvent: (event: ApplyEvent & TryEvent) => void,
  finish?: (undo: () => void) => void,
  steps?: (event: ApplyEvent) => void,
): Promise<boolean> {
  onEvent({
    event: "start",
    total: changes.length,
    commands: changes.reduce((sum, change) => sum + change.steps.length, 0),
  });

  const done: number[] = [];
  const undo = () => {
    for (const index of [...done].reverse()) {
      onEvent({ event: "change", index, state: "undone", output: "" });
    }
  };

  for (const [index, change] of changes.entries()) {
    onEvent({ event: "change", index, state: "running", output: "" });

    for (const [at, { argv }] of change.steps.entries()) {
      const command = argv.join(" ");

      steps?.({
        event: "command",
        index,
        step: at + 1,
        steps: change.steps.length,
        command,
        state: "running",
      });

      steps?.({
        event: "command",
        index,
        step: at + 1,
        steps: change.steps.length,
        command,
        state: "done",
      });

      if (index === 0 && at === 0 && fake.holdAfterCommand !== null) {
        await fake.holdAfterCommand;
      }
    }

    if (fake.gate !== null) {
      await Promise.race([
        fake.gate,
        new Promise<void>((resolve) => {
          const poll = () =>
            fake.stopped > 0 ? resolve() : setTimeout(poll, 5);

          poll();
        }),
      ]);
    }

    if (fake.failAt === index || fake.stopped > 0) {
      onEvent({
        event: "change",
        index,
        state: "failed",
        output: `${change.id} failed`,
      });
      undo();

      return false;
    }

    done.push(index);
    onEvent({
      event: "change",
      index,
      state: "done",
      output: fake.doneOutput ?? "ok",
    });
  }

  if (finish === undefined) {
    return true;
  }

  finish(undo);

  return true;
}

export function setupDeps(
  port: SetupPort,
  overrides: Partial<SetupModalDeps> = {},
): SetupModalDeps {
  return {
    port,
    reloadSensors: () => {},
    scanAfterApply: () => {},
    onDoctor: () => {},
    onClose: () => {},
    now: () => Date.now(),
    ...overrides,
  };
}
