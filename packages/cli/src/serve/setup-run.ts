import { resolve } from "node:path";
import {
  createScan,
  type PlannedChange,
  PluginEnvironment,
  Rehearsal,
  RepositoryRoot,
  RunRecords,
  type SetupChoices,
  type SetupEntry,
  SetupRunId,
  type SetupScan,
  type SetupStop,
  type SetupSurveyRepository,
  TimedEntry,
} from "@recognizer/core";
import { RunLogAdapter } from "../adapters/filesystem/run-log-adapter.js";
import type { Io } from "../cli.js";
import { CompositionRoot } from "../composition-root.js";
import { ConfigurationComposition } from "../configuration-composition.js";
import { toolchainFolderFrom } from "../plugin-bootstrap.js";
import { askedBy } from "../run-log.js";
import { scanPorts } from "../scan-container.js";
import { requestFrom } from "../scan-main.js";
import { SurveyWireMapping } from "./setup-survey-wire.js";
import { ArgsError, text } from "./wire.js";

export const SETUP_ACTIONS = ["survey", "recommend", "apply", "try"] as const;

export type SetupAction = (typeof SETUP_ACTIONS)[number];

export interface SetupRequest {
  repository: string;
  action: SetupAction;
  environment: Record<string, string>;
  args: Record<string, unknown>;
}

export interface HeldSetupRun {
  run: SetupRunId;
  surveys: SetupSurveyRepository;
}

export interface SetupStopControl {
  stop: SetupStop;
  request(): void;
  settled: Promise<void>;
}

export function parseSetup(args: Record<string, unknown>): SetupRequest {
  const repository = resolve(text(args, "repository"));
  const action = args.action;

  if (!SETUP_ACTIONS.includes(action as SetupAction)) {
    throw new ArgsError([`action must be one of ${SETUP_ACTIONS.join(", ")}`]);
  }

  const environment: Record<string, string> = {};
  const given = args.environment;

  if (typeof given === "object" && given !== null && !Array.isArray(given)) {
    for (const [name, value] of Object.entries(given)) {
      if (typeof value === "string") {
        environment[name] = value;
      }
    }
  }

  return { repository, action: action as SetupAction, environment, args };
}

export function stopControl(): SetupStopControl {
  let requested = false;
  let handler: () => void = () => {};
  let finish: () => void = () => {};
  const settled = new Promise<void>((resolveDone) => {
    finish = resolveDone;
  });

  return {
    stop: {
      requested: () => requested,
      onRequest: (next) => {
        handler = next;

        if (requested) {
          next();
        }
      },
      settled: () => finish(),
    },
    request: () => {
      requested = true;
      handler();
    },
    settled,
  };
}

function failure(action: SetupAction, reason: string): unknown {
  if (action === "survey") {
    return { status: "unavailable", reason };
  }

  if (action === "recommend") {
    return {
      status: "failed",
      reason,
      subtype: null,
      costUsd: null,
      durationMs: null,
    };
  }

  return { status: "failed", reason };
}

function reasonOf(error: unknown): string {
  return (
    (error as { messages?: string[] }).messages?.join("; ") ??
    (error as Error).message
  );
}

function scanOver(io: Io): SetupScan {
  return {
    extract: async (root, onLine) => {
      try {
        const running = createScan(scanPorts(io, "all")).start(
          requestFrom([root.value, "--extract"], io).request,
        );

        for await (const event of running.events) {
          onLine(JSON.stringify(event));
        }

        const outcome = await running.outcome;

        if (outcome.status === "finished") {
          return { ok: true };
        }

        const reason = (outcome as { reason?: unknown }).reason;

        return {
          ok: false,
          reason: `the scan ${outcome.status}${typeof reason === "string" ? `: ${reason}` : ""}`,
        };
      } catch (error) {
        return { ok: false, reason: reasonOf(error) };
      }
    },
  };
}

function runEntry(entry: SetupEntry) {
  return TimedEntry.of(entry.name, {
    command: entry.command,
    status: entry.status,
    duration_ms: entry.durationMs,
    stderr: entry.output,
    ...(entry.reason === undefined ? {} : { reason: entry.reason }),
  }).entry();
}

function choicesOf(args: Record<string, unknown>): SetupChoices {
  const value = args.choices;

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ArgsError(["choices must be an object"]);
  }

  return value as SetupChoices;
}

export class SetupPreviewCall {
  constructor(private readonly surveys: SetupSurveyRepository) {}

  reply(args: Record<string, unknown>) {
    const outcome = new CompositionRoot().previewSetup(this.surveys).execute({
      root: RepositoryRoot.of(resolve(text(args, "repository"))),
      run: SetupRunId.of(text(args, "run")),
      choices: choicesOf(args),
    });

    if (outcome.status === "refused") {
      throw new Error(outcome.reason);
    }

    return {
      changes: outcome.changes,
      dropped: outcome.dropped,
      rehearsal: outcome.rehearsal,
    };
  }
}

export async function runSetupAction(
  io: Io,
  request: SetupRequest,
  control: SetupStopControl,
  held: HeldSetupRun,
  emit: (line: string) => void,
): Promise<unknown> {
  const { repository: root, action, args } = request;
  const environment = PluginEnvironment.from({
    pairs: request.environment,
    toolchainFolder: toolchainFolderFrom(process.env),
  }).pairs;
  const configuration = new ConfigurationComposition(io, {
    environment,
    scan: scanOver(io),
    surveys: held.surveys,
  }).useCases();

  try {
    if (action === "survey") {
      const read = await configuration.readSetup({
        root: RepositoryRoot.of(root),
        parts: "survey-and-doctor",
        extract: args.extract === true,
        onLine: emit,
        run: held.run,
      });

      return read.status === "ok"
        ? {
            ...read,
            survey: new SurveyWireMapping(read.survey).wire(),
            run: held.run.value,
          }
        : failure(action, read.failure.reason());
    }

    if (action === "recommend") {
      return await configuration.recommendPolicy({
        root: RepositoryRoot.of(root),
        model: typeof args.model === "string" ? args.model : "",
        run: SetupRunId.of(text(args, "run")),
        onLine: emit,
        environment,
        stop: control.stop,
      });
    }

    const read = await configuration.readSetup({
      root: RepositoryRoot.of(root),
      parts: "survey",
      extract: false,
      onLine: () => {},
    });

    if (read.status !== "ok") {
      control.stop.settled();

      return failure(action, read.failure.reason());
    }

    const survey = read.survey;
    const built = configuration.buildSetupChanges({
      survey,
      choices: choicesOf(args),
    });
    const onEvent = (event: unknown) => emit(JSON.stringify(event));

    if (action === "apply") {
      const startedAt = io.now();
      const entries: ReturnType<typeof runEntry>[] = [];
      const outcome = await configuration.applySetup({
        root: RepositoryRoot.of(root),
        changes: built.changes,
        stop: control.stop,
        onEvent,
        onEntry: (entry) => entries.push(runEntry(entry)),
      });

      if (outcome.status === "refused") {
        return outcome;
      }

      const problem = new RunLogAdapter(io).record(
        RepositoryRoot.of(root),
        RunRecords.finished({
          kind: "setup",
          startedAt,
          finishedAt: io.now(),
          by: askedBy(io, undefined),
          arguments: [],
          entries,
        }).record,
      );

      if (problem !== null) {
        io.stderr(`could not write run log: ${problem.message}\n`);
      }

      return { status: "finished", result: outcome.result };
    }

    const changes: PlannedChange[] = Rehearsal.of(survey).changes(
      built.changes,
    );
    const outcome = await configuration.trySetup({
      root: RepositoryRoot.of(root),
      changes,
      stop: control.stop,
      onEvent,
    });

    return outcome.status === "refused"
      ? outcome
      : { status: "finished", result: outcome.result };
  } catch (error) {
    control.stop.settled();

    return failure(action, reasonOf(error));
  }
}
