import {
  type AnalysisDescriptor,
  analysisDescriptorOf,
  coreSentenceOf,
  documentFreshness,
  type Finding,
  findingsDocumentOrderOf,
  identityKey,
  type LanguageUnchecked,
  measuredFiles,
  Repository,
  type SensorRowState,
  sensorRowStateOf,
  splitDocument,
  storedSensorStale,
  structureScanned,
  suiteStandings,
} from "@recognizer/core";
import {
  InputError,
  parseBaseline,
  parseConfig,
  parsePolicy,
  readFindingsText,
  readOverlayText,
  resolveStructureSettings,
} from "recognizer";
import type { PlannedWork } from "./estimate-text";
import {
  type InstalledSensor,
  type InstalledSensors,
  NO_INPUTS,
  type Refusal,
  type SensorInputs,
  type SensorsPort,
  type StoredResults,
  type WorkRequest,
} from "./sensor-run";

function sentencesOf(findings: readonly Finding[]): Record<string, string> {
  const sentences: Record<string, string> = {};

  for (const finding of findings) {
    const sentence = coreSentenceOf(finding);

    if (sentence !== null) {
      sentences[finding.id] = sentence;
    }
  }

  return sentences;
}

export type FakeInputs = {
  policy: string | null;
  config: string | null;
  baseline: string | null;
  refused: string[];
  registeredSensors?: string[];
  describerRegistered?: boolean;
  describer?: { command: string[]; version: string };
};

const FAKE_DESCRIBER = {
  command: [
    "recognizer-describe-fake",
    "run",
    "--model",
    "{model}",
    "{request}",
  ],
  version: "1",
};

function describerOf(texts: FakeInputs) {
  if (texts.describer !== undefined) {
    return texts.describer;
  }

  return texts.describerRegistered === true ? FAKE_DESCRIBER : undefined;
}

export type FakeSensors = SensorsPort & {
  files: Map<string, string>;
  texts: FakeInputs;
  structure: Repository | null;
  lastRun: string | null;
  refused: string[];
  overlays: Map<string, string>;
  modifiedOverlays: Map<string, number>;
  overlaysRefused: string[];
  refusals: Record<string, Refusal>;
  testsHash: string | null;
  removed: string[];
  list: InstalledSensors;
  analysisDisplay: string | null;
  analysisUnchecked: string[] | null;
  analysisUncheckedByLanguage: LanguageUnchecked[] | null;
  rereads: number;
  modified: Map<string, number>;
  work: Map<string, PlannedWork | null>;
  workRequests: WorkRequest[];
  holdWork: boolean;
  releaseWork(): void;
  editInputs(inputs: Partial<FakeInputs>): void;
};

function problemOf(error: unknown): string {
  return error instanceof InputError
    ? [...new Set(error.messages)].join("; ")
    : (error as Error).message;
}

export function typedInputs(given: Partial<FakeInputs>): SensorInputs {
  const texts: FakeInputs = {
    policy: null,
    config: null,
    baseline: null,
    refused: [],
    ...given,
  };

  const attempt = <T>(text: string | null, parse: (text: string) => T) => {
    if (text === null) {
      return { value: null, problem: null };
    }

    try {
      return { value: parse(text), problem: null };
    } catch (error) {
      return { value: null, problem: problemOf(error) };
    }
  };
  const config = attempt(texts.config, (text) => parseConfig(text));
  const policy = attempt(texts.policy, parsePolicy);
  const baseline = attempt(texts.baseline, (text) =>
    parseBaseline(text).map(identityKey),
  );

  return {
    ...NO_INPUTS,
    configText: texts.config,
    config: config.value,
    configProblem: config.problem,
    configDisplayName: "the config file",
    policyDisplayName: "the policy file",
    registeredSensors: texts.registeredSensors ?? [],
    describerRegistered: describerOf(texts) !== undefined,
    policy: policy.value,
    policyProblem: policy.problem,
    baseline: baseline.value,
    baselineProblem: baseline.problem,
    refused: texts.refused,
  };
}

export function fakeSensors(
  files: Record<string, string> = {},
  inputs: Partial<FakeInputs> = {},
  overlays: Record<string, string> = {},
  installed: InstalledSensors | InstalledSensor[] = [],
): FakeSensors {
  const listed: InstalledSensor[] = Array.isArray(installed)
    ? installed
    : installed.status === "ok"
      ? installed.sensors
      : [];
  const registersEverything = [
    "sensors:",
    ...listed.map(({ name }) => `  ${name}: {}`),
  ].join("\n");
  const held: (() => void)[] = [];
  const fake: FakeSensors = {
    files: new Map(Object.entries(files)),
    texts: {
      policy: null,
      config: listed.length === 0 ? null : `${registersEverything}\n`,
      baseline: null,
      refused: [],
      ...inputs,
    },
    structure: null,
    lastRun: null,
    refused: [],
    overlays: new Map(Object.entries(overlays)),
    modifiedOverlays: new Map(),
    overlaysRefused: [],
    refusals: {},
    testsHash: null,
    removed: [],
    rereads: 0,
    analysisDisplay: null,
    analysisUnchecked: null,
    analysisUncheckedByLanguage: null,
    list: Array.isArray(installed)
      ? { status: "ok", sensors: installed }
      : installed,
    modified: new Map(),
    work: new Map(),
    workRequests: [],
    holdWork: false,
    releaseWork() {
      fake.holdWork = false;

      for (const release of held.splice(0)) {
        release();
      }
    },
    async plannedWork(request) {
      fake.workRequests.push(request);

      if (fake.holdWork) {
        await new Promise<void>((release) => held.push(release));
      }

      return fake.work.get(request.sensor) ?? null;
    },
    async describer() {
      const configured = describerOf(fake.texts);

      return configured === undefined
        ? { status: "unavailable", reason: "no describer is registered" }
        : { status: "ok", ...configured };
    },
    async sensorList() {
      return fake.list;
    },
    async analysis(): Promise<AnalysisDescriptor> {
      const settings = resolveStructureSettings(typedInputs(fake.texts).config);
      const text = fake.files.get("structure");
      let stored = null;

      if (text !== undefined) {
        try {
          const {
            findings: _records,
            suites: _suites,
            ...header
          } = readFindingsText(text, "structure");

          stored = header;
        } catch {
          stored = null;
        }
      }

      const descriptor = analysisDescriptorOf(settings, stored);

      return {
        ...descriptor,
        manifest:
          fake.analysisDisplay === null
            ? descriptor.manifest
            : { ...descriptor.manifest, display: fake.analysisDisplay },
        unchecked: fake.analysisUnchecked ?? descriptor.unchecked,
        uncheckedByLanguage:
          fake.analysisUncheckedByLanguage ?? descriptor.uncheckedByLanguage,
      };
    },
    async rows() {
      const tests = fake.testsHash;
      const registered = new Set(typedInputs(fake.texts).registeredSensors);
      const rows: Record<string, SensorRowState> = {};
      const structure = fake.structure ?? Repository.empty;
      const scopedNames = new Set(
        fake.list.status === "ok"
          ? fake.list.sensors
              .filter((sensor) => sensor.scoped === true)
              .map((sensor) => sensor.name)
          : [],
      );
      const stored = new Map<string, { unreadable: boolean; stale: boolean }>();

      for (const name of fake.refused) {
        stored.set(name, { unreadable: true, stale: false });
      }

      for (const [name, text] of fake.files) {
        try {
          const document = readFindingsText(text, name);

          stored.set(name, {
            unreadable: false,
            stale: storedSensorStale(
              structure,
              tests,
              {
                ...(document.inputs === undefined
                  ? {}
                  : { inputs: document.inputs }),
                ...(document.tests === undefined
                  ? {}
                  : { tests: document.tests }),
              },
              scopedNames.has(name),
            ),
          });
        } catch {
          stored.set(name, { unreadable: true, stale: false });
        }
      }

      for (const name of new Set([...registered, ...stored.keys()])) {
        const one = stored.get(name);

        if (name === "structure") {
          if (one?.unreadable === true) {
            rows[name] = "failed";
          }

          continue;
        }

        if (one === undefined && !registered.has(name)) {
          continue;
        }

        rows[name] = sensorRowStateOf({
          scanned: structureScanned(structure),
          registered: registered.has(name),
          unreadable: one?.unreadable === true,
          read: one !== undefined && !one.unreadable,
          stale: one?.stale === true,
        });
      }

      return rows;
    },
    async rereadSensors() {
      fake.rereads += 1;
    },
    async readResults(tests = null): Promise<StoredResults> {
      const findings: StoredResults["findings"] = {
        files: [],
        refused: fake.refused.map((name) => ({
          name,
          reason: "could not be read",
        })),
      };
      const overlays: StoredResults["overlays"] = {
        files: [],
        refused: fake.overlaysRefused.map((name) => ({
          name,
          reason: "could not be read",
        })),
      };
      const freshness: StoredResults["freshness"] = {};

      for (const [name, text] of fake.files) {
        try {
          const document = readFindingsText(text, name);

          const { findings: _records, suites: _suites, ...header } = document;
          const split = splitDocument(
            fake.structure ?? Repository.empty,
            document,
            tests,
          );

          findings.files.push({
            name,
            document: header,
            modifiedMs: fake.modified.get(name) ?? null,
            shown: split.shown,
            hidden: split.hidden,
            sentences: sentencesOf([...split.shown, ...split.hidden]),
            measured: measuredFiles(
              fake.structure ?? Repository.empty,
              null,
              name,
              documentFreshness(
                fake.structure ?? Repository.empty,
                {
                  ...(document.inputs === undefined
                    ? {}
                    : { inputs: document.inputs }),
                  ...(document.tests === undefined
                    ? {}
                    : { tests: document.tests }),
                },
                tests,
              ),
            ),
            suites: suiteStandings(document.suites),
          });

          if (fake.structure !== null) {
            freshness[name] = documentFreshness(
              fake.structure,
              {
                ...(document.inputs === undefined
                  ? {}
                  : { inputs: document.inputs }),
                ...(document.tests === undefined
                  ? {}
                  : { tests: document.tests }),
              },
              tests,
            );
          }
        } catch (error) {
          findings.refused.push({ name, reason: problemOf(error) });
        }
      }

      for (const [name, text] of fake.overlays) {
        try {
          overlays.files.push({
            name,
            overlay: readOverlayText(text),
            modifiedMs: fake.modifiedOverlays.get(name) ?? null,
          });
        } catch (error) {
          overlays.refused.push({ name, reason: problemOf(error) });
        }
      }

      const analysis = await fake.analysis().catch(() => null);
      const names = findings.files.map(({ name }) => name);

      return {
        findings,
        overlays,
        documentOrder: findingsDocumentOrderOf({
          structureRan:
            analysis === null
              ? names.includes("structure")
              : analysis.status.status === "ran",
          names,
        }),
        refusals: fake.refusals,
        freshness,
        lastRun: fake.lastRun,
      };
    },
    async readTestsHash() {
      return fake.testsHash;
    },
    async clearResults(name) {
      fake.removed.push(name);
      fake.files.delete(name);
      fake.overlays.delete(name);
    },
    async inputs() {
      return typedInputs(fake.texts);
    },
    editInputs(next) {
      fake.texts = { ...fake.texts, ...next };
    },
  };

  return fake;
}
