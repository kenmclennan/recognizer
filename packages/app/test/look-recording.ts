import { Repository } from "@recognizer/core";
import type { Loaded } from "../src/scan-loading";
import { repositoryOfDocuments } from "./scan-documents";

export type RecordedCommand = {
  command: string;
  args: Record<string, unknown>;
  reply: unknown;
  at?: number;
};

export type SerialisedLoaded = Omit<Loaded, "scans" | "repository"> & {
  scans: { file: string; language: string; document: unknown }[];
};

export type Recording = {
  loaded: SerialisedLoaded;
  commands: RecordedCommand[];
  events: unknown[];
  batches?: number[];
  answers: Record<string, unknown>;
  marks?: Record<string, number>;
  commandMarks?: Record<string, number>;
  holdRunRecords?: boolean;
};

export function commandKey(
  command: string,
  args: Record<string, unknown> | undefined,
): string {
  return `${command} ${JSON.stringify(withLookRepository(args ?? {}))}`;
}

const LOOK_REPOSITORY = "<look repository>";

function withLookRepository(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withLookRepository);
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [
      key,
      key === "repository" && typeof one === "string"
        ? LOOK_REPOSITORY
        : withLookRepository(one),
    ]),
  );
}

export function serialiseLoaded(
  loaded: Loaded,
  documents: { file: string; language: string; document: unknown }[],
): SerialisedLoaded {
  const { scans, repository: _repository, ...rest } = loaded;

  return JSON.parse(
    JSON.stringify({
      ...rest,
      scans: scans.map(({ file }) => ({
        file,
        language: documents.find((one) => one.file === file)?.language,
        document: documents.find((one) => one.file === file)?.document,
      })),
    }),
  );
}

export function reviveLoaded(serialised: SerialisedLoaded): Loaded {
  const scans = serialised.scans.map(({ file, language, document }) => ({
    file,
    repository: repositoryOfDocuments([{ language, document }]),
  }));

  return {
    ...serialised,
    scans,
    repository: Repository.join(scans.map((one) => one.repository)),
  };
}

export function answerFor(
  recording: Recording,
  command: string,
  args: Record<string, unknown> | undefined,
  upTo?: number,
  call?: number,
  commandsUpTo?: number,
): unknown {
  const key = commandKey(command, args);
  const starting = command === "core_call" && args?.op === "scan.start";
  const asked =
    commandsUpTo === undefined || starting
      ? recording.commands
      : recording.commands.slice(0, commandsUpTo);
  const matches = asked.filter(
    (one) =>
      commandKey(one.command, one.args) === key &&
      (upTo === undefined || starting || (one.at ?? 0) <= upTo),
  );

  if (matches.length > 0) {
    const ordered = command === "core_call" && args?.op === "scan.start";
    const nth = ordered && call !== undefined ? call : matches.length;

    return (matches[Math.min(nth, matches.length) - 1] as RecordedCommand)
      .reply;
  }

  if (command === "core_call" && args?.op === "scan.plan") {
    const planned = asked.filter(
      (one) =>
        one.command === "core_call" &&
        one.args.op === "scan.plan" &&
        (upTo === undefined || (one.at ?? 0) <= upTo),
    );

    if (planned.length > 0) {
      return (planned[planned.length - 1] as RecordedCommand).reply;
    }
  }

  if (command.startsWith("plugin:")) {
    return null;
  }

  const op = command === "core_call" ? String(args?.op) : command;

  if (op in recording.answers) {
    return recording.answers[op];
  }

  throw new Error(`no recorded answer for ${command} ${JSON.stringify(args)}`);
}
