import { baseName } from "../path.js";
import type { Principle } from "../principles.js";
import type { ParsedDocument } from "./document-validators.port.js";
import {
  type FindingEntry,
  FindingSentence,
} from "./finding-sentence.value-object.js";
import type {
  InstalledMetric,
  InstalledSensorEntry,
} from "./installed-sensors.value-object.js";
import { ManifestGrammars } from "./manifest-grammars.value-object.js";
import { PlaceholderKey } from "./placeholder-key.value-object.js";
import {
  type PlaceholderDeclaration,
  PlaceholderSet,
} from "./placeholder-set.value-object.js";
import type { PluginEvents } from "./plugin-events.value-object.js";
import { PluginProgram } from "./plugin-program.value-object.js";
import { PluginProtocol } from "./plugin-protocol.value-object.js";
import { RunVerdict } from "./run-verdict.value-object.js";

export type PluginKind = "scanner" | "sensor" | "describer";

export const MANIFEST_TIMEOUT_MS = 10_000;

export const OPEN_RUN_LIMIT_MS = 600_000;

export interface Manifest {
  readonly kind: PluginKind;
  readonly name: string;
  readonly display: string;
  readonly description?: string;
  readonly expansion?: string;
  readonly settings_title?: string;
  readonly version: string;
  readonly protocol: number;
  readonly install: string;
  readonly check: boolean;
  readonly long_running: boolean;
  readonly time_limit_seconds?: number;
  readonly units: string[];
  readonly settings: unknown[];
  readonly languages?: unknown[];
  readonly scan_schema_version?: number;
  readonly metrics?: unknown[];
  readonly findings?: FindingEntry[];
  readonly principles?: Principle[];
  readonly runs_tests?: boolean;
  readonly suite_keys?: { readonly section: unknown; readonly keys: unknown[] };
  readonly placeholders?: Record<string, PlaceholderDeclaration>;
  readonly reports_tests?: boolean;
  readonly scoped?: boolean;
  readonly narrowed_by_policy?: boolean;
  readonly planned_work?: { readonly verb: string };
  readonly setup_survey?: { readonly order: number };
  readonly log_path?: string;
  readonly prompt_version?: string;
  readonly prices?: Record<
    string,
    { readonly input: number; readonly output: number }
  >;
}

export type ManifestRead =
  | { readonly ok: true; readonly manifest: Manifest }
  | { readonly ok: false; readonly reason: string };

export interface ManifestRun {
  readonly started: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut?: boolean;
}

export interface ManifestReader {
  manifest(value: unknown): string | null;
  parse(text: string): ParsedDocument;
}

export interface PluginFacts {
  readonly protocol: number;
  readonly scanSchemaVersion: number;
  readonly scanBreakingVersions: readonly number[];
  readonly findingsVersion: number;
}

interface LimitSetting {
  readonly key: string;
  readonly type?: string;
  readonly labels?: unknown;
  readonly units?: unknown;
  readonly limit?: { readonly metric: string; readonly severity?: string };
}

interface ChoicesBy {
  readonly key: string;
  readonly choices: Record<string, string[]>;
}

export type LeftDocument =
  | { readonly state: "absent" }
  | { readonly state: "invalid"; readonly message: string }
  | { readonly state: "valid"; readonly document: Record<string, unknown> };

export interface ProtocolProblem {
  readonly severity: "warn" | "fail";
  readonly reason: string;
}

export class PluginManifest {
  constructor(private readonly manifest: Manifest) {}

  static interpret(
    command: string,
    run: ManifestRun,
    reader: ManifestReader,
  ): ManifestRead {
    if (!run.started) {
      return { ok: false, reason: `${command} could not be started` };
    }

    if (run.timedOut === true) {
      return { ok: false, reason: `${command} manifest timed out` };
    }

    if (run.status !== 0) {
      return {
        ok: false,
        reason: `${command} manifest exited ${run.status ?? "without a status"}`,
      };
    }

    const read = reader.parse(run.stdout);

    if (!read.parsed) {
      return { ok: false, reason: `${command} manifest did not print JSON` };
    }

    const problem = reader.manifest(read.document);

    return problem === null
      ? { ok: true, manifest: read.document as Manifest }
      : { ok: false, reason: `${command} manifest: ${problem}` };
  }

  namingProblem(command: string): string | null {
    const { kind, name } = this.manifest;
    const expected = new PluginProgram(kind, name).text();
    const actual = baseName(command);

    return actual === expected
      ? null
      : `the command is named ${actual}, but a ${kind} called ${name} must be named ${expected}`;
  }

  protocolProblem(current: number): ProtocolProblem | null {
    const { name, protocol, install } = this.manifest;
    const judged = new PluginProtocol(current).judge(protocol);

    if (judged === "current") {
      return null;
    }

    if (judged === "previous") {
      return {
        severity: "warn",
        reason: `${name} speaks protocol ${protocol}, the previous one (current is ${current}); upgrade it: ${install}`,
      };
    }

    return {
      severity: "fail",
      reason: `${name} speaks protocol ${protocol}, which this recognizer (protocol ${current}) does not support; fix: ${install}`,
    };
  }

  folderGranularityProblem(): string | null {
    const { protocol, metrics } = this.manifest;
    const folder = (
      (metrics ?? []) as { name: string; granularity?: string }[]
    ).find((entry) => entry.granularity === "folder");

    return protocol < 6 && folder !== undefined
      ? `${folder.name} declares folder granularity, which needs protocol 6`
      : null;
  }

  sentenceProblems(): string[] {
    return (this.manifest.findings ?? []).flatMap((entry) =>
      new FindingSentence(entry)
        .problems(this.manifest.protocol)
        .map((text) => `${entry.kind}: ${text}`),
    );
  }

  grammarProblems(): string[] {
    const grammars = new ManifestGrammars(this.manifest);
    const missing = grammars.withoutVocabulary();
    const fieldless = grammars.withoutFields();

    return [
      ...(missing.length === 0
        ? []
        : [
            `grammar ${missing.join(", ")} publishes no vocabulary, so its comments and literals enter fingerprints and no function shape is trivial`,
          ]),
      ...(fieldless.length === 0
        ? []
        : [
            `grammar ${fieldless.join(", ")} publishes no fields declaration, so it is unknown whether a function can be named or operator-based complexity counted`,
          ]),
    ];
  }

  limitProblems(): string[] {
    const { manifest } = this;
    const settings = this.limitSettings();
    const metrics = ((manifest.metrics ?? []) as { name: string }[]).map(
      (entry) => entry.name,
    );

    return settings.flatMap((setting) => {
      const placeholder = new PlaceholderKey(setting.key).firstToken();
      const found: string[] = [];

      if (placeholder === undefined) {
        for (const field of ["labels", "units"] as const) {
          if (setting[field] !== undefined) {
            found.push(
              `${setting.key}: ${field} needs a key with a placeholder`,
            );
          }
        }
      }

      const { limit } = setting;

      if (limit === undefined) {
        return found;
      }

      if (manifest.kind !== "sensor") {
        found.push(`${setting.key}: only a sensor may declare a limit`);
      } else if (PlaceholderKey.looksLikePlaceholder(limit.metric)) {
        if (limit.metric !== placeholder) {
          found.push(
            `${setting.key}: limit metric ${limit.metric} is not the key's own placeholder`,
          );
        }
      } else if (!metrics.includes(limit.metric)) {
        found.push(
          `${setting.key}: limit metric ${limit.metric} is not a metric of ${manifest.name}`,
        );
      }

      if (
        limit.severity !== undefined &&
        !settings.some(
          (other) => other.key === limit.severity && other.type === "enum",
        )
      ) {
        found.push(
          `${setting.key}: limit severity ${limit.severity} is not an enum setting of ${manifest.name}`,
        );
      }

      return found;
    });
  }

  placeholderProblems(): string[] {
    const { manifest } = this;
    const declared = new PlaceholderSet(manifest.placeholders ?? {});
    const problems: string[] = [];
    const used = new Set<string>();

    for (const name of declared.uncompilable()) {
      problems.push(`${name}: pattern does not compile`);
    }

    for (const key of this.keys()) {
      for (const name of new PlaceholderKey(key).names()) {
        used.add(name);

        if (!declared.has(name)) {
          problems.push(
            `${key}: uses the placeholder <${name}> that the manifest does not declare`,
          );
        }
      }
    }

    for (const name of declared.names()) {
      if (!used.has(name)) {
        problems.push(`${name}: declared but no key uses it`);
      }
    }

    const published = manifest.settings as Record<string, unknown>[];

    if (
      manifest.kind === "sensor" &&
      published.length > 0 &&
      published.every(
        (setting) =>
          setting.label === undefined && setting.labels === undefined,
      )
    ) {
      problems.push(
        `${manifest.name}: publishes settings but none has a label or labels, so it gets no Settings pane`,
      );
    }

    for (const setting of published) {
      const first = new PlaceholderKey(String(setting.key)).first();
      const pattern = first === undefined ? null : declared.pattern(first);

      if (first === undefined || pattern === null) {
        continue;
      }

      for (const field of ["labels", "units", "defaults"]) {
        const entries = setting[field];

        if (entries === undefined || entries === null) {
          continue;
        }

        for (const value of Object.keys(entries as object)) {
          if (!pattern.test(value)) {
            problems.push(
              `${String(setting.key)}: ${field} entry ${value} does not match <${first}>`,
            );
          }
        }
      }
    }

    return problems;
  }

  choicesByProblems(): string[] {
    const { manifest } = this;
    const keys = new Set(this.keys());
    const suite = manifest.suite_keys;
    const settings = [
      ...(manifest.settings as Record<string, unknown>[]),
      ...(suite === undefined ? [] : (suite.keys as Record<string, unknown>[])),
    ];

    return settings.flatMap((setting) => {
      const choicesBy = setting.choices_by as ChoicesBy | undefined;

      if (choicesBy === undefined) {
        return [];
      }

      const name = String(setting.key);
      const found: string[] = [];
      const values = (setting.values as string[] | undefined) ?? [];

      if (setting.type !== "enum") {
        found.push(`${name}: choices_by is allowed only on an enum setting`);
      }

      if (!keys.has(choicesBy.key)) {
        found.push(
          `${name}: choices_by key ${choicesBy.key} is not a key of ${manifest.name}`,
        );
      }

      for (const [value, options] of Object.entries(choicesBy.choices)) {
        for (const option of options) {
          if (!values.includes(option)) {
            found.push(
              `${name}: choices_by option ${option} for ${value} is not among its values`,
            );
          }
        }
      }

      return found;
    });
  }

  runArguments(
    target: { repository: string; commit: string },
    outputFile: string,
    request: string | undefined,
    describerWords: readonly string[],
  ): string[] | null {
    const { kind } = this.manifest;

    if (kind === "scanner") {
      return [
        "run",
        target.repository,
        "--output",
        outputFile,
        "--commit",
        target.commit,
      ];
    }

    if (kind === "sensor") {
      return [
        "run",
        "--repository",
        target.repository,
        "--commit",
        target.commit,
        "--output",
        outputFile,
      ];
    }

    return request === undefined || this.unfilledKey(describerWords) !== null
      ? null
      : describerWords.map((word) => this.filled(word, request));
  }

  sampleExtensions(): string[] {
    const languages = (this.manifest.languages ?? []) as {
      readonly extensions?: readonly string[];
    }[];

    return languages.flatMap((language) =>
      language.extensions?.[0] ? [language.extensions[0]] : [],
    );
  }

  sensorEntry(): InstalledSensorEntry {
    const manifest = this.manifest;
    const metrics = (manifest.metrics ?? []) as InstalledMetric[];

    return {
      name: manifest.name,
      display: manifest.display,
      ...(manifest.description === undefined
        ? {}
        : { description: manifest.description }),
      ...(manifest.expansion === undefined
        ? {}
        : { expansion: manifest.expansion }),
      ...(manifest.settings_title === undefined
        ? {}
        : { settings_title: manifest.settings_title }),
      install: manifest.install,
      runs_tests: manifest.runs_tests === true,
      ...(manifest.suite_keys === undefined
        ? {}
        : { suite_keys: manifest.suite_keys }),
      placeholders: manifest.placeholders ?? {},
      scoped: manifest.scoped === true,
      ...(manifest.planned_work === undefined
        ? {}
        : { planned_work: manifest.planned_work }),
      ...(manifest.log_path === undefined
        ? {}
        : { log_path: manifest.log_path }),
      listed: metrics.length > 0,
      metrics,
      findings: manifest.findings ?? [],
      settings: manifest.settings,
      ...(manifest.principles === undefined
        ? {}
        : { principles: manifest.principles }),
    };
  }

  private defaultOf(key: string): string | null {
    const entry = this.manifest.settings.find(
      (one) =>
        typeof one === "object" &&
        one !== null &&
        (one as Record<string, unknown>).key === key &&
        (one as Record<string, unknown>).scope === "machine",
    ) as Record<string, unknown> | undefined;
    const value = entry?.default;

    return typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
      ? String(value)
      : null;
  }

  private placeholderKey(word: string): string | null {
    const match = /^\{(\w+)\}$/.exec(word);

    return match === null || match[1] === "request"
      ? null
      : (match[1] as string);
  }

  private unfilledKey(words: readonly string[]): string | null {
    for (const word of words) {
      const key = this.placeholderKey(word);

      if (key !== null && this.defaultOf(key) === null) {
        return key;
      }
    }

    return null;
  }

  private filled(word: string, request: string): string {
    if (word === "{request}") {
      return request;
    }

    const key = this.placeholderKey(word);

    return key === null ? word : (this.defaultOf(key) as string);
  }

  noDefaultProblem(
    request: string | undefined,
    describerWords: readonly string[],
  ): string | null {
    if (this.manifest.kind !== "describer" || request === undefined) {
      return null;
    }

    const key = this.unfilledKey(describerWords);

    return key === null
      ? null
      : `the manifest publishes no ${key} default to check with`;
  }

  runLimitMs(): number {
    const { long_running, time_limit_seconds } = this.manifest;

    return long_running || time_limit_seconds === undefined
      ? OPEN_RUN_LIMIT_MS
      : time_limit_seconds * 1000;
  }

  stopVerdict(
    run: ManifestRun,
    sent: boolean,
    left: () => LeftDocument,
    events: PluginEvents,
  ): RunVerdict {
    const finishedEarly = RunVerdict.warn(
      "finished before it could be stopped",
    );

    if (!sent || run.status === 0) {
      return finishedEarly;
    }

    if (this.manifest.kind === "describer") {
      return RunVerdict.ok();
    }

    const document = left();

    if (document.state === "absent") {
      return RunVerdict.ok();
    }

    if (document.state === "invalid") {
      return RunVerdict.fail(
        `the document left after SIGTERM is invalid: ${document.message}`,
      );
    }

    if (
      this.manifest.kind !== "scanner" &&
      document.document.stopped === undefined &&
      document.document.partial === undefined
    ) {
      return events.reachedStartTotal()
        ? finishedEarly
        : RunVerdict.fail(
            "the document left after SIGTERM is complete, but the run had not reported all its work",
          );
    }

    return RunVerdict.ok();
  }

  private limitSettings(): LimitSetting[] {
    return this.manifest.settings as LimitSetting[];
  }

  private keys(): string[] {
    const suite = this.manifest.suite_keys;

    return [
      ...(this.manifest.settings as { key: string }[]).map(
        (entry) => entry.key,
      ),
      ...(suite === undefined
        ? []
        : [
            (suite.section as { key: string }).key,
            ...(suite.keys as { key: string }[]).map((entry) => entry.key),
          ]),
    ];
  }
}
