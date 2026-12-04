import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type ApplyEvent,
  type DoctorReport,
  InvalidRequest,
  type PlannedChange,
  PolicyRecommendations,
  Rehearsal,
  Repository,
  RepositoryRoot,
  type RunEntry,
  RunRecords,
  ScanLocation,
  type SetupChoices,
  type SetupEntry,
  type SetupStop,
  TimedEntry,
  type TryEvent,
} from "@recognizer/core";
import { RunLogAdapter } from "./adapters/filesystem/run-log-adapter.js";
import { ScanDocumentsAdapter } from "./adapters/filesystem/scan-documents-adapter.js";
import { type Io, onStop } from "./cli.js";
import { CompositionRoot } from "./composition-root.js";
import {
  ConfigurationComposition,
  UnavailableSetupScan,
} from "./configuration-composition.js";
import { detectLanguages } from "./detect.js";
import { InputError } from "./errors.js";
import { askedBy } from "./run-log.js";
import { CachedScanFile } from "./scan-command.js";
import { languageRulesOf } from "./scanners.js";
import { SurveyWireMapping } from "./serve/setup-survey-wire.js";

const USAGE = [
  "usage: recognizer setup survey [REPOSITORY] [--scan <file>] [--json]",
  "       recognizer setup changes [REPOSITORY] --choices <file> [--scan <file>] [--json]",
  "       recognizer setup recommend [REPOSITORY] --input <file> [--scan <file>] [--json]",
  "       recognizer setup apply [REPOSITORY] --choices <file>",
  "       recognizer setup try [REPOSITORY] --choices <file>",
];

function readJsonFile(io: Io, file: string, flag: string): unknown {
  let text: string;

  try {
    text = io.readFile(resolve(file));
  } catch (error) {
    throw new InputError([
      `cannot read ${flag} file ${file}: ${(error as Error).message}`,
    ]);
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    throw new InputError([
      `${flag} file ${file} is not JSON: ${(error as Error).message}`,
    ]);
  }
}

function readScan(io: Io, file: string): Repository {
  const read = new ScanDocumentsAdapter(io).file(
    ScanLocation.of(resolve(file)),
    {
      validate: false,
    },
  );

  if (read.ok) {
    return read.repository;
  }

  throw new InputError([
    read.stage === "read"
      ? `cannot read --scan file ${file}: ${read.detail}`
      : `--scan file ${file} is not JSON: ${read.detail}`,
  ]);
}

function choicesOf(io: Io, file: string | undefined): SetupChoices {
  if (file === undefined) {
    throw new InputError(USAGE);
  }

  const value = readJsonFile(io, file, "--choices");

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InputError(["--choices must hold a JSON object"]);
  }

  return value as SetupChoices;
}

function scansFor(io: Io, root: string, file: string | undefined): Repository {
  if (file !== undefined) {
    return readScan(io, file);
  }

  const rules = languageRulesOf(
    new CompositionRoot().discoverScanners(io).discover().scanners,
  );

  const parts: Repository[] = [];

  for (const language of detectLanguages(io, root, rules)) {
    const cached = new CachedScanFile(io).read(root, language);

    switch (cached.kind) {
      case "loaded":
        parts.push(cached.repository);
        break;
      case "absent":
      case "stale":
        break;
      case "corrupt":
        throw cached.refusal();
    }
  }

  return Repository.join(parts);
}

function stopFor(): { stop: SetupStop; release: () => void } {
  let requested = false;
  let handler: () => void = () => {};
  let finish: () => void = () => {};
  const done = new Promise<void>((resolveDone) => {
    finish = resolveDone;
  });
  const off = onStop(() => {
    requested = true;
    handler();

    return done;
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
    release: () => {
      finish();
      off();
    },
  };
}

function runEntry(entry: SetupEntry): RunEntry {
  return TimedEntry.of(entry.name, {
    command: entry.command,
    status: entry.status,
    duration_ms: entry.durationMs,
    stderr: entry.output,
    ...(entry.reason === undefined ? {} : { reason: entry.reason }),
  }).entry();
}

export async function runApply(
  io: Io,
  root: string,
  changes: PlannedChange[],
  emit: (event: ApplyEvent<DoctorReport>) => void,
  argv: string[] = [],
): Promise<boolean> {
  const startedAt = io.now();
  const entries: RunEntry[] = [];
  const { stop, release } = stopFor();

  try {
    const outcome = await new ConfigurationComposition(io, {
      scan: new UnavailableSetupScan(),
      surveys: new CompositionRoot().setupSurveys(),
    })
      .useCases()
      .applySetup({
        root: RepositoryRoot.of(root),
        changes,
        stop,
        onEvent: emit,
        onEntry: (entry) => entries.push(runEntry(entry)),
      });

    if (outcome.status === "refused") {
      throw new InputError([outcome.reason.trimEnd()]);
    }

    const problem = new RunLogAdapter(io).record(
      RepositoryRoot.of(root),
      RunRecords.finished({
        kind: "setup",
        startedAt,
        finishedAt: io.now(),
        by: askedBy(io, undefined),
        arguments: argv,
        entries,
      }).record,
    );

    if (problem !== null) {
      io.stderr(`could not write run log: ${problem.message}\n`);
    }

    return outcome.ok;
  } finally {
    release();
  }
}

export async function runTry(
  io: Io,
  root: string,
  changes: PlannedChange[],
  emit: (event: TryEvent) => void,
): Promise<boolean> {
  const { stop, release } = stopFor();

  try {
    const outcome = await new ConfigurationComposition(io, {
      scan: new UnavailableSetupScan(),
      surveys: new CompositionRoot().setupSurveys(),
    })
      .useCases()
      .trySetup({
        root: RepositoryRoot.of(root),
        changes,
        stop,
        onEvent: emit,
      });

    if (outcome.status === "refused") {
      throw new InputError([outcome.reason.trimEnd()]);
    }

    return outcome.ok;
  } finally {
    release();
  }
}

export async function runSetup(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean" },
      scan: { type: "string" },
      choices: { type: "string" },
      input: { type: "string" },
    },
  });
  const [verb, given, ...extra] = positionals;

  if (verb === undefined || extra.length > 0) {
    throw new InputError(USAGE);
  }

  const root = resolve(given ?? ".");
  const configuration = new ConfigurationComposition(io, {
    scan: new UnavailableSetupScan(),
    surveys: new CompositionRoot().setupSurveys(),
  }).useCases();
  const surveyed = async (file: string | undefined) => {
    const read = await configuration.readSetup({
      root: RepositoryRoot.of(root),
      parts: "survey",
      extract: false,
      onLine: () => {},
      ...(file === undefined ? {} : { scan: readScan(io, file) }),
    });

    if (read.status !== "ok") {
      const { cause, messages } = read.failure;

      throw cause instanceof Error ? cause : new InputError([...messages]);
    }

    return read.survey;
  };

  if (verb === "survey") {
    if (values.choices !== undefined || values.input !== undefined) {
      throw new InputError(USAGE);
    }

    const survey = await surveyed(values.scan);

    io.stdout(
      `${JSON.stringify(new SurveyWireMapping(survey).wire(), null, 2)}\n`,
    );

    return 0;
  }

  if (verb === "changes") {
    const choices = choicesOf(io, values.choices);
    const built = configuration.buildSetupChanges({
      survey: await surveyed(values.scan),
      choices,
    });

    io.stdout(`${JSON.stringify(built, null, 2)}\n`);

    return 0;
  }

  if (verb === "recommend") {
    if (values.input === undefined) {
      throw new InputError(USAGE);
    }

    const policy = new CompositionRoot()
      .policyDocuments(io)
      .read(RepositoryRoot.of(root));

    if (!policy.ok) {
      throw new InvalidRequest([policy.reason]);
    }

    const answer = PolicyRecommendations.against(
      policy.document,
      scansFor(io, root, values.scan),
    ).recommend(readJsonFile(io, values.input, "--input"));

    io.stdout(`${JSON.stringify(answer, null, 2)}\n`);

    return 0;
  }

  if (verb === "apply" || verb === "try") {
    const choices = choicesOf(io, values.choices);
    const survey = await surveyed(undefined);
    const built = configuration.buildSetupChanges({ survey, choices });
    const emit = (event: unknown) => io.stdout(`${JSON.stringify(event)}\n`);
    const ok =
      verb === "apply"
        ? await runApply(io, root, built.changes, emit, argv)
        : await runTry(
            io,
            root,
            Rehearsal.of(survey).changes(built.changes),
            emit,
          );

    return ok ? 0 : 1;
  }

  throw new InputError(USAGE);
}
