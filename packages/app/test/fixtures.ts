import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DescriptionLines,
  DocumentCommit,
  Finding,
  FindSensorGapsUseCase,
  KindPattern,
  type ManifestFacts,
  MeasuredFiles,
  MissedModulesSearch,
  NoLiveRows,
  PublishedLimitRules,
  type PublishedLimits,
  Repository,
  type SensorFindings,
  TestsDigest,
} from "@recognizer/core";
import {
  type ConfigWire,
  ConfigWireMapping,
  DescribeGap,
  type KeySchema,
  type PaneDescriber,
  type PaneSensor,
  type PlanRequest,
  type PlanRow,
  PlanScanUseCase,
  PluginOrder,
  parseConfig,
  parseKeySchema,
  ScanPlans,
  type ScanPlanView,
} from "recognizer";
import { manifest as structureManifest } from "../../sensor-structure/src/manifest";
import { buildCatalog, type FindingCatalog } from "../src/finding-catalog";
import type { FreshnessModel } from "../src/freshness-text";
import { installedSensorsOf } from "../src/repository-state-model";
import {
  type PlannedRun,
  plannedRun as plannedFromView,
  type ResultsMode,
} from "../src/scan-freshness";
import type { LoadedScan } from "../src/scan-loading";
import {
  type PanelInput,
  planRequestOf,
  type RowSensor,
  rowSensors,
  type ScanPanelModel,
  type ScanTicks,
  scanPanel,
} from "../src/scan-panel-model";
import type { InstalledSensor } from "../src/sensor-run";
import { type LoadedPlanData, planFactsOf } from "./plan-service-fake";
import type { DocScan } from "./unit/repository-from";
import { repositoryFrom } from "./unit/repository-from";

const STRUCTURE_DOCUMENTS = join(
  dirname(fileURLToPath(import.meta.url)),
  "structure-documents",
);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export function fixtureScan(
  name: string,
  file = "scan.json",
  commit: string | null = null,
): LoadedScan & { document: DocScan } {
  const text = readFileSync(join(REPO, "fixtures", name, file), "utf8");
  const document = { ...JSON.parse(text), commit } as DocScan;

  return {
    file: "scan.python.json",
    repository: repositoryFrom([document]),
    document,
  };
}

export function fixturePolicy(name: string): string {
  return readFileSync(
    join(REPO, "fixtures", name, ".recognizer/policy.yaml"),
    "utf8",
  );
}

export function fixtureBaseline(name: string): string {
  return readFileSync(
    join(REPO, "fixtures", name, ".recognizer/baselines/violations.json"),
    "utf8",
  );
}

export function expectedModuleIds(language: string): string[] {
  const text = readFileSync(
    join(REPO, "fixtures", language, "expected-scan.json"),
    "utf8",
  );

  return (JSON.parse(text) as DocScan).modules.map((module) => module.id);
}

export function expectedScan(language: string): DocScan {
  const text = readFileSync(
    join(REPO, "fixtures", language, "expected-scan.json"),
    "utf8",
  );

  return JSON.parse(text) as DocScan;
}

export const CURRENT = "abc1234";

export function structureDocument(
  name: string,
  policyText: string | null,
  commit = CURRENT,
): SensorFindings {
  const { repository } = fixtureScan(name, "scan.json", commit);
  const document = structureDocumentOf(repository, policyText, commit);

  return commit === CURRENT ? document : outOfDate(document);
}

export function structureDocumentOf(
  repository: Repository,
  policyText: string | null,
  commit: string,
  warnings: Record<string, boolean> = {
    cycle: true,
    orphan: true,
    unused_exports: false,
    private_imports: true,
    long_function: true,
    complexity: true,
  },
): SensorFindings {
  const files = repository.files.map((file) => [file.path, file.hash]);
  const sorted = Object.fromEntries(
    Object.keys(warnings)
      .sort()
      .map((name) => [name, warnings[name]]),
  );
  const inputs = JSON.stringify([files, policyText, sorted]);
  const key = createHash("sha256").update(inputs).digest("hex");
  const path = join(STRUCTURE_DOCUMENTS, `${key}.json`);

  if (!existsSync(path)) {
    throw new Error(
      `no stored structure document for key ${key} (inputs ${inputs})`,
    );
  }

  const stored = JSON.parse(readFileSync(path, "utf8")) as SensorFindings;

  return {
    ...stored,
    commit,
    modified: false,
    findings: stored.findings.map((one) => Finding.stored(one)),
  };
}

function outOfDate(document: SensorFindings): SensorFindings {
  return {
    ...document,
    inputs: Object.fromEntries(
      Object.keys(document.inputs ?? {}).map((id) => [id, "0".repeat(64)]),
    ),
  };
}

function checkInputs(): Record<string, string> {
  const { repository } = fixtureScan("check", "scan.json", CURRENT);

  return new MeasuredFiles(repository, null).inputs();
}

export function secondSensorDocument(
  module: string,
  summary = "too many magic numbers",
  principle = "name-your-constants",
  commit = CURRENT,
): SensorFindings {
  const document: SensorFindings = {
    sensor: { name: "lint", version: "1" },
    commit,
    modified: false,
    settings: {},
    inputs: checkInputs(),
    findings: [
      Finding.stored({
        id: `magic:${module}`,
        kind: "magic-numbers",
        severity: "warning",
        principle,
        summary,
        files: [module],
      }),
    ],
  };

  return commit === CURRENT ? document : outOfDate(document);
}

export function planSync(
  request: PlanRequest,
  facts: LoadedPlanData,
): ScanPlanView {
  const scans = facts.scans;
  const all = scans.files.map(({ path }) => path);

  return new PlanScanUseCase({
    readSensorRows: () => facts.sensors,
    readModules: () => all,
    findSensorGaps: (root, rows, modules, edited, added) =>
      new FindSensorGapsUseCase({
        structure: { read: () => scans },
        findings: {
          measuredOf: (_root, name) => facts.measured[name.value] ?? null,
        },
        tests: {
          current: () =>
            facts.tests === null
              ? TestsDigest.NONE
              : TestsDigest.of(facts.tests),
        },
      }).find(root, rows, modules, edited, added),
    findDescribeGap: (_root, modules) =>
      facts.describerRegistered
        ? DescribeGap.of((id) => facts.lineKinds(id), modules).stale
        : null,
    findMissedModules: (_root, rows, found) => {
      const { extractions } = scans;
      const scanned = extractions[0]?.commit ?? null;
      const registered = new Set(
        rows.filter(({ registered }) => registered).map(({ name }) => name),
      );

      return new MissedModulesSearch({
        scope: found.scope,
        scanned: new Set(scans.scannedHashes().keys()),
        gaps: found.gaps,
        never: found.never,
        changed: found.changed,
        scan: {
          commit: scanned === null ? null : DocumentCommit.of(scanned),
          modified: extractions.some(
            (extraction) => extraction.modified !== false,
          ),
          languageOf: new Map(
            scans.files.map(({ path, language }) => [path, language]),
          ),
        },
        sensors: rows
          .filter(({ name }) => registered.has(name))
          .flatMap(({ name }) => {
            const stored = facts.documents[name];

            if (stored === undefined) {
              return [];
            }

            const { unknownFiles, ...lists } = stored;

            return [
              {
                name,
                ...lists,
                ...(unknownFiles === undefined
                  ? {}
                  : {
                      unknown: {
                        commit: DocumentCommit.of(scanned as string),
                        modified: extractions.some(
                          (extraction) => extraction.modified !== false,
                        ),
                        ...unknownFiles,
                      },
                    }),
              },
            ];
          }),
      }).found();
    },
    liveRowFacts: () => new NoLiveRows().facts(),
  }).plan(request);
}

export function withPlan(
  input: PanelInput,
  sensors: RowSensor[] = rowSensors(
    input.config,
    input.installed,
    input.registeredSensors,
  ),
  stored: Parameters<typeof planFactsOf>[2] = {},
): PanelInput {
  const recorded = input.sensors.find(
    ({ measured }) => measured?.tests !== undefined,
  )?.measured?.tests;
  const tests =
    input.tests ?? (recorded === undefined ? null : TestsDigest.of(recorded));
  const known = new Set(
    (input.scans ?? Repository.empty).files.map(({ path }) => path),
  );
  const missing = input.lines.modules.filter((id) => !known.has(id));
  const scans =
    missing.length === 0
      ? (input.scans ?? Repository.empty)
      : Repository.join([
          input.scans ?? Repository.empty,
          repositoryFrom([
            {
              modules: missing.map((id) => ({
                id,
                members: [{ kind: "function" }],
              })),
              edges: [],
              files: [],
            } as unknown as DocScan,
          ]),
        ]);
  const given = { ...input, scans, tests: tests ?? null };

  return {
    ...input,
    plan: {
      view: planSync(planRequestOf(given), planFactsOf(given, sensors, stored)),
      settled: true,
    },
  };
}

export function scanPanelSync(input: PanelInput): ScanPanelModel {
  return scanPanel(withPlan(input));
}

export function plannedRun(
  model: FreshnessModel,
  mode: ResultsMode,
  ticks: ScanTicks,
  rows: (PlanRow & { display?: string })[],
  scope: string[] | null,
  all: string[],
): PlannedRun {
  const view = ScanPlans.of(
    rows,
    {
      gaps: model.gaps,
      never: new Set(
        model.rows
          .filter(({ state }) => state.kind === "never-run")
          .map(({ key }) => key),
      ),
    },
    all,
  ).planFor({ mode, ticks, scope, changed: model.update, added: [] });

  return plannedFromView(model, mode, view, rows);
}

export function wiredConfigOf(text: string): ConfigWire {
  return new ConfigWireMapping(parseConfig(text)).wire();
}

export function configOf(text: string | null): ConfigWire | null {
  if (text === null) {
    return null;
  }

  try {
    return wiredConfigOf(text);
  } catch {
    return null;
  }
}

const EXAMPLES = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../schema/manifest-examples/valid",
);

const SENSOR_EXAMPLE = /^sensor-(?!folder-metrics\.json$)(.+)\.json$/;

export function installedNames(): string[] {
  return readdirSync(EXAMPLES)
    .map((file) => SENSOR_EXAMPLE.exec(file)?.[1])
    .filter((name): name is string => name !== undefined)
    .sort();
}

type ManifestDocument = Omit<
  InstalledSensor,
  "runsTests" | "listed" | "plannedWork" | "logPath"
> & {
  runs_tests: boolean;
  planned_work?: { verb: string };
  log_path?: string;
};

export function installedSensor(name: string): InstalledSensor {
  return installedSensorOf(
    JSON.parse(
      readFileSync(join(EXAMPLES, `sensor-${name}.json`), "utf8"),
    ) as ManifestDocument,
  );
}

function installedSensorOf(document: ManifestDocument): InstalledSensor {
  const { runs_tests, ...rest } = document;

  return {
    name: rest.name,
    display: rest.display,
    description: rest.description,
    ...(rest.expansion === undefined ? {} : { expansion: rest.expansion }),
    ...(rest.settings_title === undefined
      ? {}
      : { settings_title: rest.settings_title }),
    runsTests: runs_tests,
    scoped: rest.scoped,
    ...(rest.planned_work === undefined
      ? {}
      : { plannedWork: rest.planned_work }),
    ...(rest.log_path === undefined ? {} : { logPath: rest.log_path }),
    listed: rest.metrics.length > 0,
    metrics: rest.metrics,
    findings: rest.findings.map((entry) => ({
      ...entry,
      groupKey: new KindPattern(entry.kind).groupKey(),
    })),
    settings: rest.settings,
    ...(rest.principles === undefined ? {} : { principles: rest.principles }),
  };
}

export function installedSensors(): InstalledSensor[] {
  return new PluginOrder(installedNames().map(installedSensor)).sorted();
}

export function structureSensor(): InstalledSensor {
  return installedSensorOf(
    JSON.parse(JSON.stringify(structureManifest())) as ManifestDocument,
  );
}

export function installedSensorsWithStructure(): InstalledSensor[] {
  return new PluginOrder([...installedSensors(), structureSensor()]).sorted();
}

export function structureCatalog(): FindingCatalog {
  return buildCatalog({
    status: "ok",
    sensors: installedSensorsWithStructure(),
  });
}

export function paneSources(): {
  sensors: PaneSensor[];
  describers: PaneDescriber[];
} {
  const read = (file: string) =>
    JSON.parse(readFileSync(join(EXAMPLES, file), "utf8")) as PaneSensor &
      PaneDescriber;

  return {
    sensors: new PluginOrder(
      installedNames().map((name) => read(`sensor-${name}.json`)),
    ).sorted(),
    describers: [read("describer.json")],
  };
}

const STRUCTURE_MANIFEST = join(REPO, "fixtures/structure/manifest.json");

const DISPLAY_FIELDS = new Set([
  "label",
  "labels",
  "unit",
  "units",
  "order",
  "limit",
  "section",
  "scope",
  "switch",
  "choices_by",
]);

interface StructureManifest extends PaneSensor {
  placeholders: Record<string, { values: string[] }>;
  settings: Record<string, unknown>[];
}

function structureFixtureManifest(): StructureManifest {
  return JSON.parse(
    readFileSync(STRUCTURE_MANIFEST, "utf8"),
  ) as StructureManifest;
}

export function structurePaneSensor(): PaneSensor {
  const manifest = structureFixtureManifest();

  return {
    name: manifest.name,
    display: manifest.display,
    ...(manifest.settings_title === undefined
      ? {}
      : { settings_title: manifest.settings_title }),
    runs_tests: manifest.runs_tests,
    settings: manifest.settings,
  };
}

export function structureKeySchema(): KeySchema {
  const manifest = structureFixtureManifest();
  const parsed = parseKeySchema(
    JSON.stringify({
      keys_version: 1,
      owner: "sensors",
      placeholders: Object.fromEntries(
        Object.entries(manifest.placeholders).map(([name, { values }]) => [
          name,
          `^(${values.join("|")})$`,
        ]),
      ),
      sections: [],
      keys: manifest.settings.map((entry) => ({
        ...Object.fromEntries(
          Object.entries(entry).filter(([name]) => !DISPLAY_FIELDS.has(name)),
        ),
        key: `sensors.${manifest.name}.${entry.key as string}`,
      })),
    }),
  );

  if (!("schema" in parsed)) {
    throw new Error(parsed.reason);
  }

  return parsed.schema;
}

export function plainSensor(
  name: string,
  over: Partial<InstalledSensor> = {},
): InstalledSensor {
  return {
    name,
    display: name,
    description: "",
    runsTests: false,
    scoped: false,
    listed: true,
    metrics: [],
    findings: [],
    settings: [],
    ...over,
  };
}

export function descriptionsOf(
  modules: string[],
  kindOf: (id: string) => "current" | "out-of-date" | "missing",
  at: number | null = null,
): DescriptionLines {
  const kinds = modules.map((id) => ({ id, kind: kindOf(id) }));

  return {
    kind: "read",
    at,
    described: kinds
      .filter(({ kind }) => kind !== "missing")
      .map(({ id }) => id),
    stale: kinds.filter(({ kind }) => kind !== "current").map(({ id }) => id),
  };
}

export function publishedLimitsOf(text: string | null): PublishedLimits {
  return PublishedLimitRules.of([
    {
      settings: structureManifest().settings,
      values:
        text === null
          ? {}
          : parseConfig(text).sensorSettings("structure", JSON),
    },
  ]).limits();
}

const STRUCTURAL_ANALYSIS_FACTS: ManifestFacts = {
  display: "Structural analysis",
  description: "",
  runsTests: false,
  scoped: false,
  listed: false,
  findings: [],
  settings: [],
  metrics: [
    {
      name: "complexity",
      label: "cc",
      title: "Complexity",
      help: "Cyclomatic complexity of each function.",
      type: "count",
      granularity: "member",
      bad: "high",
    },
    {
      name: "function_length",
      label: "len",
      title: "Function length",
      help: "Lines in each function's body.",
      type: "count",
      granularity: "member",
      bad: "high",
    },
    {
      name: "duplication",
      label: "dup",
      title: "Duplication",
      help: "Lines in each file repeated elsewhere.",
      type: "count",
      granularity: "module",
      bad: "high",
    },
  ],
};

export function publishedAnalysisSensor(): InstalledSensor {
  const installed = installedSensorsOf({
    repository: "/repo",
    revision: 1,
    registry: {
      catalog: { state: "read" },
      entries: [
        {
          name: "structure",
          registered: true,
          manifest: STRUCTURAL_ANALYSIS_FACTS,
          reason: null,
        },
      ],
    },
    run: null,
    results: {},
    freshness: {},
    unreadableReports: 0,
    earlierFailure: null,
    inputsDigest: "d",
    planInputsDigest: "p",
    limits: publishedLimitsOf(null),
    rows: {},
    unreadable: {},
    outcomes: {},
    structure: { kind: "never-run" },
    descriptions: { kind: "unread" },
    work: { running: [], started: null },
  }) as { status: "ok"; sensors: InstalledSensor[] };

  return installed.sensors[0] as InstalledSensor;
}
