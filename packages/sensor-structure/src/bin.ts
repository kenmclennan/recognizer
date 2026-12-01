#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";
import {
  sensorFindingsDocument,
  validateFindings,
} from "recognizer/sensor-library";
import { manifestText, NAME, PROGRAM, packageVersion } from "./manifest.js";
import { measure } from "./measure.js";
import { parseSettings, UsageError } from "./settings.js";

const VERBS = "manifest, check, run, guide";
const USAGE = `usage: ${PROGRAM} manifest | check [--repository <dir>] | guide | run --repository <dir> --commit <sha> --output <file> [--settings <json>]`;
const EVENT_PREFIX = "recognizer-event ";
const UNIT = "modules";
const STOP_EXIT = 143;

function emit(event: Record<string, unknown>): void {
  process.stderr.write(`${EVENT_PREFIX}${JSON.stringify(event)}\n`);
}

function writeDocument(output: string, document: unknown): void {
  const temporary = `${output}.${process.pid}.tmp`;

  writeFileSync(temporary, `${JSON.stringify(document, null, 2)}\n`);
  renameSync(temporary, output);
}

interface RunArguments {
  repository: string;
  commit: string;
  output: string;
  settings: string | null;
}

function parseRunArguments(args: string[]): RunArguments {
  const found = new Map<string, string>();

  for (let index = 0; index < args.length; index += 2) {
    const name = args[index] as string;
    const value = args[index + 1];

    if (
      value === undefined ||
      !["--repository", "--commit", "--output", "--settings"].includes(name)
    ) {
      throw new UsageError(USAGE);
    }

    found.set(name, value);
  }

  const repository = found.get("--repository");
  const commit = found.get("--commit");
  const output = found.get("--output");

  if (
    repository === undefined ||
    commit === undefined ||
    output === undefined
  ) {
    throw new UsageError(USAGE);
  }

  return {
    repository,
    commit,
    output,
    settings: found.get("--settings") ?? null,
  };
}

function modifiedIn(repository: string): boolean {
  const status = spawnSync("git", ["-C", repository, "status", "--porcelain"], {
    encoding: "utf8",
  });

  return (status.stdout ?? "").trim() !== "";
}

async function run(args: string[]): Promise<number> {
  const { repository, commit, output, settings } = parseRunArguments(args);
  const limits = parseSettings(settings);
  const modified = modifiedIn(repository);
  const version = packageVersion();
  const state = { measured: 0, total: 1 };

  process.on("SIGTERM", () => {
    writeDocument(output, {
      findings_version: 2,
      sensor: { name: NAME, version },
      commit,
      modified,
      inputs: {},
      settings: { ...limits },
      findings: [],
      stopped: { measured: state.measured, total: state.total },
    });
    process.exit(STOP_EXIT);
  });

  emit({ event: "start", total: state.total, unit: UNIT });

  const measured = await measure(repository, limits);

  if (measured.error !== null || measured.document === null) {
    process.stderr.write(`${measured.error ?? "no findings"}\n`);

    return 1;
  }

  state.total = Math.max(measured.files, 1);
  state.measured = state.total;

  const document = sensorFindingsDocument({
    ...measured.document,
    sensor: { name: NAME, version },
    commit,
    modified,
    settings: { ...measured.document.settings, ...limits },
  });

  validateFindings(document, { name: NAME, commit });
  writeDocument(output, document);
  emit({
    event: "progress",
    done: state.measured,
    total: state.total,
    unit: UNIT,
  });

  return 0;
}

async function main(args: string[]): Promise<number> {
  const [verb, ...rest] = args;

  if (verb === "manifest" && rest.length === 0) {
    process.stdout.write(manifestText());

    return 0;
  }

  if (verb === "--version" && rest.length === 0) {
    process.stdout.write(`${packageVersion()}\n`);

    return 0;
  }

  if (verb === "check") {
    process.stdout.write(`${JSON.stringify({ gaps: [], notes: [] })}\n`);

    return 0;
  }

  if (verb === "guide") {
    process.stdout.write(
      `${PROGRAM} measures a repository's structure from its scan caches and writes one findings file.\nIt reads .recognizer/cache/scan.*.json, so scan the repository first.\nIt needs git on PATH and Node 22 or later.\n`,
    );

    return 0;
  }

  if (verb !== "run") {
    process.stderr.write(
      `${PROGRAM}: the first argument must be a verb: ${VERBS}\n`,
    );

    return 2;
  }

  try {
    return await run(rest);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);

    return error instanceof UsageError ? 2 : 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
