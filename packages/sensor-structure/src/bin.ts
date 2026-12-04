#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { validateOverlay } from "recognizer";
import {
  installedScannerPlugins,
  sensorFindingsDocument,
  validateFindings,
} from "recognizer/sensor-library";
import { CompositionRoot } from "./composition-root.js";
import { JudgedScanners } from "./domain/judged-scanners.value-object.js";
import { ScannerGrammars } from "./domain/scanner-grammars.value-object.js";
import {
  manifestText,
  NAME,
  overlayMetrics,
  PROGRAM,
  packageVersion,
} from "./manifest.js";
import { overlayDocument } from "./overlay.js";
import { declaredSentenceOf } from "./sentences.js";
import { parseSettings, UsageError } from "./settings.js";

const VERBS = "manifest, check, run, guide";
const USAGE = `usage: ${PROGRAM} manifest | check [--repository <dir>] | guide | run --repository <dir> --commit <sha> --output <file> [--settings <json>]`;
const EVENT_PREFIX = "recognizer-event ";
const UNIT = "modules";
const STOP_EXIT = 143;
const REPORTING_PROTOCOL = 4;

function reportingMode(): boolean {
  return Number(process.env.RECOGNIZER_PROTOCOL) >= REPORTING_PROTOCOL;
}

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
  const sensed = parseSettings(settings);
  const limits = { huge_function_limit: sensed.huge_function_limit };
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

  const measured = await new CompositionRoot()
    .structureSensor()
    .measure(repository, sensed);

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
    ...(measured.unmeasuredParts.length > 0
      ? { unmeasuredParts: measured.unmeasuredParts }
      : {}),
  });

  for (const record of document.findings) {
    record.summary = declaredSentenceOf(record);
  }

  validateFindings(document, { name: NAME, commit });

  if (reportingMode()) {
    const findings = document.findings;
    const result: Record<string, unknown> = {
      event: "result",
      overlay: Object.fromEntries(
        Object.entries(measured.values).filter(
          ([, byId]) => Object.keys(byId).length > 0,
        ),
      ),
    };

    if (findings.length > 0) {
      result.findings = findings;
    }

    emit(result);
    emit({
      event: "settled",
      modified,
      settings: document.settings,
      inputs: document.inputs,
      ...(document.unmeasured_parts === undefined
        ? {}
        : { unmeasured_parts: document.unmeasured_parts }),
    });
  } else {
    const overlay = overlayDocument(
      NAME,
      version,
      commit,
      modified,
      measured.values,
      measured.overlayInputs,
    );

    validateOverlay(overlay, { commit, modified, metrics: overlayMetrics() });

    const overlayFile = join(
      repository,
      ".recognizer/cache/overlays/structure.json",
    );

    mkdirSync(dirname(overlayFile), { recursive: true });
    writeDocument(overlayFile, overlay);
    writeDocument(output, document);
  }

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
    const gaps = JudgedScanners.of(
      process.env.RECOGNIZER_LANGUAGES,
      process.env.RECOGNIZER_SCANNERS,
      installedScannerPlugins(),
    )
      .scanners()
      .flatMap((scanner) => new ScannerGrammars(scanner).gaps());

    process.stdout.write(`${JSON.stringify({ gaps, notes: [] })}\n`);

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
