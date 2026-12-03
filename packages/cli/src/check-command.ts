import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type BaselineFlags,
  CheckFlags,
  type CheckReport,
  CheckRepositoryUseCase,
  checkRepositoryFresh,
  type Finding,
  InvalidRequest,
  PluginName,
  PolicyPath,
  type Ranked,
  type ReportedViolation,
  type ReportedWarning,
  RepositoryRoot,
  ruleText,
  ScanLocation,
  SensingServices,
  SensorResultsWiring,
  type SensorStatus,
  STRUCTURE_SENSOR_NAME,
  uncheckedKindsOf,
  type Violation,
} from "@recognizer/core";
import { BaselineAdapter } from "./adapters/filesystem/baseline-adapter.js";
import { FindingsAdapter } from "./adapters/filesystem/findings-adapter.js";
import {
  documentRuleOf,
  findingRecordOf,
} from "./adapters/filesystem/findings-translator.js";
import { PolicyAdapter } from "./adapters/filesystem/policy-adapter.js";
import { ScanDocumentsAdapter } from "./adapters/filesystem/scan-documents-adapter.js";
import { ScanStagingAdapter } from "./adapters/filesystem/scan-staging-adapter.js";
import { SensorsAdapter } from "./adapters/plugins/sensors-adapter.js";
import { ScratchAdapter } from "./adapters/system/scratch-adapter.js";
import type { Io } from "./cli.js";
import { asInputError, InputError } from "./errors.js";
import { FreshPortsWiring } from "./fresh-ports.js";
import { installedLanguages } from "./published-languages.js";
import { requestFrom } from "./scan-main.js";

type FindingEvidence = ReturnType<typeof findingRecordOf>["evidence"];

interface OtherFinding {
  id: string;
  principle: string;
  fix_pattern?: string;
  summary: string;
  evidence: FindingEvidence;
  finding_id?: string;
}

interface PrintedCycle {
  id: "cycle";
  principle: "levelization";
  fix_pattern: "break-cycle";
  summary: string;
  evidence: { modules: string[]; edges: { from: string; to: string }[] };
}

interface PrintedViolation {
  from: string;
  rule: ReturnType<typeof documentRuleOf>;
  imports: { to: string; kind: string; lines: number[] }[];
  grown?: true;
}

type GrownViolation = { violation: Violation; grown: boolean };

function printViolation({
  violation,
  grown,
}: GrownViolation): PrintedViolation {
  const printed: PrintedViolation = {
    from: violation.file,
    rule: documentRuleOf(violation.rule),
    imports: violation.dependencies.map((one) => ({
      to: one.to,
      kind: one.kind,
      lines: [...one.lines],
    })),
  };

  return grown ? { ...printed, grown: true } : printed;
}

function printWarning(reported: ReportedWarning): PrintedCycle | OtherFinding {
  if (reported.type === "warning") {
    const warning = reported.value;

    if (warning.kind === "cycle") {
      return {
        id: "cycle",
        principle: warning.principle,
        fix_pattern: warning.fixPattern,
        summary: warning.summary,
        evidence: {
          modules: [...warning.files],
          edges: (warning.dependencies ?? []).map(({ from, to }) => ({
            from,
            to,
          })),
        },
      };
    }

    return otherFindingOf(warning.toFinding());
  }

  return otherFindingOf(reported.value);
}

function otherFindingOf(record: Finding): OtherFinding {
  return {
    id: record.kind,
    principle: record.principle,
    fix_pattern: record.fixPattern,
    summary: record.summary,
    evidence: findingRecordOf(record).evidence,
  };
}

function printOne(one: ReportedViolation) {
  return one.type === "violation"
    ? printViolation(one.value)
    : { ...otherFindingOf(one.value), finding_id: one.value.id };
}

function printRanked(result: Ranked) {
  return {
    violations: result.violations.map(printOne),
    new: result.new.map(printOne),
    fixed: result.fixed,
  };
}

function readInput(io: Io, path: string, what: string): string {
  try {
    return io.readFile(path);
  } catch {
    throw new InputError([`cannot read ${what} file: ${path}`]);
  }
}

function ruleLine({ violation, grown }: GrownViolation): string {
  const imports = violation.dependencies
    .map((one) => `${one.to} (${one.kind}) line ${one.lines.join(", ")}`)
    .join("; ");
  const grew = grown ? " (grew an existing violation)" : "";

  return `${violation.file}: ${ruleText(violation.rule)} - ${imports}${grew}`;
}

const TEST_FILE_LINES_SHOWN = 10;

function testFileLines(warning: ReportedWarning): string[] {
  const importers =
    warning.value.kind === "orphan" ? warning.value.testImporters : undefined;

  if (!importers || importers.length === 0) {
    return [];
  }

  const lines = importers
    .slice(0, TEST_FILE_LINES_SHOWN)
    .map(
      (entry) =>
        `  ${entry.file}: ${entry.names.length === 0 ? "(names unknown)" : entry.names.join(", ")}`,
    );

  if (importers.length > TEST_FILE_LINES_SHOWN) {
    lines.push(
      `  and ${importers.length - TEST_FILE_LINES_SHOWN} more test files`,
    );
  }

  return lines;
}

function summary(
  result: Ranked | null,
  warnings: ReportedWarning[],
  listWarnings = false,
): string {
  const lines = (result?.new ?? []).map((violation) =>
    violation.type === "violation"
      ? ruleLine(violation.value)
      : `${violation.value.summary} (${violation.value.kind})`,
  );

  if (result) {
    lines.push(
      `violations: ${result.violations.length}, new: ${result.new.length}, fixed: ${result.fixed.length}`,
    );

    if (result.fixed.length > 0) {
      lines.push("run with --update-baseline to shrink the baseline");
    }
  }

  lines.push(`warnings: ${warnings.length}`);

  if (listWarnings) {
    for (const warning of warnings) {
      lines.push(
        `warning: ${warning.value.summary}`,
        ...testFileLines(warning),
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

const OPTIONS = {
  scan: { type: "string" },
  repository: { type: "string" },
  json: { type: "boolean" },
  policy: { type: "string" },
  baseline: { type: "string" },
  "update-baseline": { type: "boolean" },
  "init-baseline": { type: "boolean" },
} as const;

function analysisReport(report: CheckReport) {
  const { unknownFiles, partlyChecked } = report;

  return {
    warnings: report.warnings.map(printWarning),
    metrics: report.metrics,
    folder_metrics: report.folderMetrics,
    measured: report.measured,
    not_measured: report.notMeasured,
    unmeasured_parts: report.unmeasuredParts,
    ...(unknownFiles === null
      ? {}
      : {
          unknown_files: {
            languages: [...unknownFiles.languages],
            files: [...unknownFiles.files],
          },
        }),
    ...(partlyChecked.length === 0
      ? {}
      : {
          partly_checked: partlyChecked.map((entry) => ({
            language: entry.language,
            unchecked: [...entry.unchecked],
            files: [...entry.files],
          })),
        }),
  };
}

function namesList(names: string[]): string {
  if (names.length <= 1) {
    return names.join("");
  }

  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function unknownLine(unknownFiles: CheckReport["unknownFiles"]): string {
  if (unknownFiles === null) {
    return "";
  }

  const count = unknownFiles.files.length;
  const kinds = namesList(uncheckedKindsOf(null));

  return `unknown: ${count} ${count === 1 ? "file" : "files"} in ${unknownFiles.languages.join(", ")}: no installed scanner publishes rules for them, so their ${kinds} findings are unknown, not clean\n`;
}

function partlyLines(partlyChecked: CheckReport["partlyChecked"]): string {
  return partlyChecked
    .map((entry) => {
      const count = entry.files.length;
      const kinds = namesList(entry.unchecked);

      return `partly checked: ${count} ${count === 1 ? "file" : "files"} in ${entry.language}: the installed scanner publishes no ${kinds} rules for them, so their ${kinds} findings are unknown, not clean\n`;
    })
    .join("");
}

async function executeScanReplay(
  values: {
    scan: string;
    policy?: string;
    baseline?: string;
    "update-baseline"?: boolean;
    "init-baseline"?: boolean;
  },
  io: Io,
): Promise<number> {
  const flags: BaselineFlags = {
    baseline: values.baseline,
    update: values["update-baseline"] === true,
    init: values["init-baseline"] === true,
  };

  asInputError(() => new CheckFlags(flags, Boolean(values.policy)).refuseBad());

  const read = asInputError(() =>
    new ScanDocumentsAdapter(io).file(ScanLocation.of(values.scan), {
      validate: true,
    }),
  );

  if (!read.ok) {
    throw new InputError([
      read.stage === "read"
        ? `cannot read scan file: ${values.scan}`
        : `scan is not valid JSON: ${read.detail}`,
    ]);
  }

  const repository = read.repository;
  const rules = values.policy
    ? asInputError(() =>
        new PolicyAdapter(io).rulesAt(PolicyPath.of(values.policy as string)),
      )
    : null;
  const baselinePath = values.policy
    ? (values.baseline ??
      join(dirname(values.policy), "baselines", "violations.json"))
    : null;
  const say = (stream: "stdout" | "stderr", text: string) =>
    stream === "stderr" ? io.stderr(text) : io.stdout(text);
  const documents = new ScanDocumentsAdapter(io);
  const ports = new FreshPortsWiring(io).ports(["sensors"], baselinePath);
  const scan = {
    repository,
    scanText: asInputError(
      () => documents.text(ScanLocation.of(values.scan)).text,
    ),
    policyText: values.policy ? readInput(io, values.policy, "policy") : null,
  };
  const replaying = new SensingServices(ports).replay(
    ports.process,
    new ScanStagingAdapter(io, new ScratchAdapter()),
    new SensorResultsWiring(ports).service(),
  );
  const report = await (async () => {
    if (rules !== null && values.policy) {
      ports.analysis.reportPolicyProblems(
        RepositoryRoot.of(""),
        repository,
        rules,
        say,
        values.policy,
      );
    }

    const replayed = await replaying.replay(say, scan);

    return new CheckRepositoryUseCase({
      analysis: ports.analysis,
      policy: { rulesAt: () => rules ?? [] },
      languages: ports.languages,
      results: { read: () => replayed.results },
      baselines: ports.baselines,
      builtInSensor: PluginName.of(STRUCTURE_SENSOR_NAME),
    }).report(
      {
        policy: rules,
        baselineRoot:
          baselinePath === null ? null : RepositoryRoot.of(resolve(".")),
        flags,
        named: [],
        rankWithoutPolicy: false,
      },
      repository,
      replayed.results,
      { failed: replayed.failed },
    );
  })().catch((error: unknown) => {
    if (error instanceof InvalidRequest) {
      throw new InputError(error.messages);
    }

    throw error;
  });
  const analysis = analysisReport(report);

  if (report.ranked === null) {
    io.stdout(`${JSON.stringify(analysis, null, 2)}\n`);
    io.stderr(summary(null, report.warnings));
    io.stderr(unknownLine(report.unknownFiles));
    io.stderr(partlyLines(report.partlyChecked));

    return report.exit;
  }

  io.stdout(
    `${JSON.stringify({ ...printRanked(report.ranked), baseline: report.baseline, ...analysis }, null, 2)}\n`,
  );
  io.stderr(summary(report.ranked, report.warnings));
  io.stderr(unknownLine(report.unknownFiles));
  io.stderr(partlyLines(report.partlyChecked));

  return report.exit;
}

function sensorLineOf(sensors: SensorStatus[]): string {
  return sensors
    .map(
      (one) =>
        `sensor ${one.name}: ${one.status}${(one.out_of_date ?? 0) > 0 ? ` (${one.out_of_date} findings out of date)` : ""}\n`,
    )
    .join("");
}

function executeRepository(
  values: {
    repository?: string;
    json?: boolean;
    policy?: string;
    baseline?: string;
    "update-baseline"?: boolean;
    "init-baseline"?: boolean;
  },
  named: string[],
  io: Io,
): number {
  const root = resolve(values.repository ?? ".");
  const policyFile =
    values.policy ??
    new PolicyAdapter(io).defaultFile(RepositoryRoot.of(root))?.value ??
    null;
  const flags: BaselineFlags = {
    baseline: values.baseline,
    update: values["update-baseline"] === true,
    init: values["init-baseline"] === true,
  };
  const baselinePath =
    values.baseline ??
    join(
      policyFile === null
        ? join(root, RepositoryRoot.FOLDER)
        : dirname(policyFile),
      "baselines",
      "violations.json",
    );
  const say = (stream: "stdout" | "stderr", text: string) =>
    stream === "stderr" ? io.stderr(text) : io.stdout(text);
  const report = asInputError(() =>
    checkRepositoryFresh(
      new FreshPortsWiring(io).ports(["sensors"], baselinePath),
      say,
      {
        root,
        policyFile,
        flags,
        named,
        scan: requestFrom([root, "--extract"], io).request,
      },
    ),
  );
  const analysis = analysisReport(report);
  const sensorLine = sensorLineOf(report.sensors);

  if (report.ranked === null) {
    io.stdout(
      values.json
        ? `${JSON.stringify({ ...analysis, sensors: report.sensors }, null, 2)}\n`
        : `${sensorLine}${summary(null, report.warnings, true)}`,
    );
    io.stderr(unknownLine(report.unknownFiles));
    io.stderr(partlyLines(report.partlyChecked));

    return report.exit;
  }

  io.stdout(
    values.json
      ? `${JSON.stringify({ ...printRanked(report.ranked), baseline: report.baseline, ...analysis, sensors: report.sensors }, null, 2)}\n`
      : `${sensorLine}${summary(report.ranked, report.warnings, true)}`,
  );
  io.stderr(unknownLine(report.unknownFiles));
  io.stderr(partlyLines(report.partlyChecked));

  return report.exit;
}

export function executeCheck(argv: string[], io: Io): number | Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: OPTIONS,
  });

  if (values.scan === undefined) {
    return executeRepository(values, positionals, io);
  }

  if (
    positionals.length !== 0 ||
    values.json !== undefined ||
    values.repository !== undefined
  ) {
    throw new InputError([
      "usage: recognizer check --scan <scan.json> [--policy <policy.yaml>]",
    ]);
  }

  return executeScanReplay({ ...values, scan: values.scan }, io);
}
