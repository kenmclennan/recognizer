import type { ConfigRepository } from "../../domain/config-repository.js";
import { findingGroupKey } from "../../domain/finding-groups.js";
import type {
  CommitResults,
  FindingsRepository,
  StoredFindings,
  StoredOverlay,
} from "../../domain/findings-repository.js";
import { InvalidEntity } from "../../domain/invalid-entity.js";
import type { LanguageRule } from "../../domain/language-rule.js";
import type { PolicyRepository } from "../../domain/policy-repository.js";
import { Repository } from "../../domain/repository.js";
import type {
  ActiveRunRead,
  ActiveRunRepository,
  MarkerFacts,
  ReadCursor,
} from "../../domain/run/active-run-repository.js";
import {
  type DescriptionLines,
  descriptionsAfterEdits,
} from "../../domain/run/description-lines.js";
import {
  type EarlierFailure,
  earlierFailureOf,
} from "../../domain/run/earlier-failure.js";
import {
  outcomesAfter,
  type PluginOutcome,
} from "../../domain/run/plugin-outcome.js";
import type { RepositoryState } from "../../domain/run/repository-state.js";
import { ResultFreshness } from "../../domain/run/result-freshness.js";
import {
  type ResultAt,
  type ResultEntry,
  ResultSet,
} from "../../domain/run/result-set.js";
import { ANALYSIS_KEY } from "../../domain/run/result-state.js";
import { Run, type RunReport } from "../../domain/run/run.js";
import { type PendingStart, workOf } from "../../domain/run/running-work.js";
import {
  type InstalledFacts,
  type ManifestFacts,
  SensorRegistry,
} from "../../domain/run/sensor-registry.js";
import {
  type SensorRowState,
  sensorRowStateOf,
} from "../../domain/run/sensor-row-state.js";
import {
  type AnalysisDescriptor,
  analysisDescriptorOf,
} from "../../domain/run/structural-analysis.js";
import {
  NO_STRUCTURE_CHANGES,
  type StructureRowChanges,
  structureRowStateOf,
} from "../../domain/run/structure-row-state.js";
import { unreadableFindingsOf } from "../../domain/run/unreadable-findings.js";
import type { RunLogRepository } from "../../domain/run-log-repository.js";
import type { Measured } from "../../domain/scan-plan.js";
import type { SensorFindingsHeader } from "../../domain/sensor-findings.js";
import type { StructureRepository } from "../../domain/structure-repository.js";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  type StructureSettings,
} from "../../domain/structure-settings.js";
import type {
  InstalledRead,
  SensorInEffect,
} from "../plugins/installed-sensors.js";
import { buildFreshness } from "../sensing/freshness.js";
import { freshnessScope, sensorStale } from "../sensing/sensor-freshness.js";
import type { Clock } from "../shared/ports/clock.js";
import type {
  BaselineText,
  CurrentTests,
  ResponsibilitiesText,
} from "./ports/current-tests.js";
import type { DescriptionLinesReader } from "./ports/description-lines.js";
import type { PublishedRules } from "./ports/published-rules.js";
import { workOutFreshness } from "./work-out-freshness.js";

export interface HeldCatalog {
  sensorsInEffect(): SensorInEffect[];
  unreadableFolders(): string[];
  readInstalled(): InstalledRead;
}

export interface RepositoryStateDependencies {
  active: ActiveRunRepository;
  runLog: RunLogRepository;
  config: ConfigRepository;
  catalog: HeldCatalog;
  findings: FindingsRepository;
  structure: StructureRepository;
  policy: PolicyRepository;
  baseline: BaselineText;
  responsibilities: ResponsibilitiesText;
  descriptions: DescriptionLinesReader;
  currentTests: CurrentTests;
  languages: PublishedRules;
  clock: Clock;
}

export type StateListener = (state: RepositoryState) => void;

interface Settling {
  runId: string;
  log: boolean;
  marker: boolean;
}

const UNKNOWN_DIGEST_READS = 5;

interface StoredFacts {
  unreadable: boolean;
  inputs?: Record<string, string>;
  tests?: string;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function factsOf(read: InstalledRead): InstalledFacts {
  const readable = new Map<string, ManifestFacts>();

  for (const sensor of read.sensors) {
    readable.set(sensor.name, {
      display: sensor.display,
      runsTests: sensor.runs_tests,
      scoped: sensor.scoped,
      listed: sensor.listed,
      ...(sensor.description === undefined
        ? {}
        : { description: sensor.description }),
      ...(sensor.expansion === undefined
        ? {}
        : { expansion: sensor.expansion }),
      ...(sensor.settings_title === undefined
        ? {}
        : { settingsTitle: sensor.settings_title }),
      ...(sensor.planned_work === undefined
        ? {}
        : { plannedWork: sensor.planned_work }),
      ...(sensor.log_path === undefined ? {} : { logPath: sensor.log_path }),
      metrics: sensor.metrics,
      findings: sensor.findings.map((entry) => ({
        ...entry,
        groupKey: findingGroupKey(entry.kind),
      })),
      settings: sensor.settings,
      ...(sensor.principles === undefined
        ? {}
        : { principles: sensor.principles }),
    });
  }

  return {
    readable,
    unreadable: new Map(read.unreadable.map((one) => [one.name, one.reason])),
  };
}

export class RepositoryStateHolder {
  private revision = 0;
  private published: RepositoryState | null = null;
  private scan: { at: number; changes: StructureRowChanges } | null = null;
  private serialised: string | null = null;
  private readonly listeners = new Set<StateListener>();
  private run: Run | null = null;
  private cursor: ReadCursor | null = null;
  private registry = SensorRegistry.unknown();
  private registered: string[] = [];
  private installed: InstalledFacts | null = null;
  private catalogNames: string | null = null;
  private results = ResultSet.empty();
  private readonly finishedSeen = new Set<string>();
  private freshness = new Map<string, ResultFreshness>();
  private freshnessKey: string | null = null;
  private rows: Record<string, SensorRowState> = {};
  private outcomes: Record<string, PluginOutcome> = {};
  private outcomesPrimed = false;
  private earlierFailure: EarlierFailure | null = null;
  private storedFacts = new Map<string, StoredFacts>();
  private inputsDigest = "";
  private planInputs = "";
  private configHash: string | null = null;
  private descriptionLines: DescriptionLines = { kind: "unread" };
  private descriptions: DescriptionLines = { kind: "unread" };
  private descriptionsKey: string | null = null;
  private installedReads = 0;
  private languageRules: LanguageRule[] | null = null;
  private analysis: AnalysisDescriptor = analysisDescriptorOf(
    DEFAULT_STRUCTURE_SETTINGS,
  );
  private structureSettings: StructureSettings | "off" =
    DEFAULT_STRUCTURE_SETTINGS;
  private structureDocument: SensorFindingsHeader | null = null;
  private structureModifiedMs: number | null = null;
  private testsDigest: string | null | undefined = undefined;
  private lastGoodTestsDigest: string | null = null;
  private unknownDigestReads = 0;
  private digestChanges = 0;
  private digestVerified = true;
  private readonly storedAt = new Map<string, ResultAt>();
  private overlayNames = new Set<string>();
  private readonly commitEntries = new Map<
    string,
    { name: string; at: ResultAt }
  >();
  private unreadableReports = 0;
  private settling: Settling | null = null;
  private readonly settled = new Set<string>();
  private killedRunning: string[] = [];
  private pendingStart: PendingStart | null = null;
  private analysisRun: string | null = null;

  constructor(
    readonly root: string,
    private readonly deps: RepositoryStateDependencies,
  ) {}

  current(): RepositoryState {
    if (this.published === null) {
      this.refresh();
    }

    return this.published as RepositoryState;
  }

  expectStart(start: PendingStart): void {
    if (this.published === null) {
      this.refresh();
    }

    if (this.pendingStart === null) {
      this.pendingStart = start;
    }

    this.publish();
  }

  releaseStart(start: PendingStart): void {
    if (this.published === null) {
      this.refresh();
    }

    if (this.pendingStart === start) {
      this.pendingStart = null;
    }

    this.publish();
  }

  scanAdopted(): void {
    this.scan = { at: this.deps.clock.now(), changes: NO_STRUCTURE_CHANGES };
    this.refresh();
  }

  scanSeeded(): void {
    if (this.scan !== null) {
      return;
    }

    this.scan = { at: 0, changes: NO_STRUCTURE_CHANGES };
    this.refresh();
  }

  scanChanged(changes: StructureRowChanges): void {
    if (this.scan === null) {
      return;
    }

    this.scan = { at: this.scan.at, changes };
    this.refresh();
  }

  active(): boolean {
    return this.run?.active === true;
  }

  subscribe(listener: StateListener): () => void {
    listener(this.current());
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  rereadInstalled(): void {
    this.installed = null;
    this.catalogNames = null;
    this.languageRules = null;
    this.installedReads += 1;
    this.refresh();
  }

  refresh(): void {
    const viewBefore = this.run?.view() ?? null;

    this.readRun();

    if (this.outcomesPrimed) {
      this.outcomes = outcomesAfter(
        this.outcomes,
        viewBefore,
        this.run?.view() ?? null,
        this.deps.clock.now(),
      );
    }

    this.earlierFailure = earlierFailureOf(
      this.earlierFailure,
      viewBefore,
      this.run?.view() ?? null,
    );

    this.outcomesPrimed = true;

    this.readRegistry();
    this.readResults();
    this.readInputs();
    this.readPlanInputs();
    this.readDescriptions();
    this.readLanguageRules();
    this.analysis = analysisDescriptorOf(
      this.structureSettings,
      this.structureDocument,
      this.languageRules ?? [],
      this.structureModifiedMs,
    );
    this.workOutFreshness();
    this.publish();
  }

  private readLanguageRules(): void {
    if (this.languageRules !== null) {
      return;
    }

    try {
      this.languageRules = this.deps.languages.rules();
    } catch {
      this.languageRules = null;
    }
  }

  private readRun(): void {
    let read: ActiveRunRead;

    try {
      read = this.deps.active.read(this.root, this.cursor);
    } catch (error) {
      read = { kind: "unreadable", reason: reasonOf(error) };
    }

    if (read.kind === "none") {
      this.run = null;
      this.cursor = null;

      return;
    }

    if (read.kind === "unreadable") {
      return;
    }

    const { record } = read;

    if (this.run === null || this.run.id !== record.runId) {
      const start = record.startedBy === "app" ? this.pendingStart : null;
      const planned = start === null ? null : start.planned;

      this.analysisRun = start?.analysis ? record.runId : null;

      if (record.startedBy === "app") {
        this.pendingStart = null;
      }

      this.run = Run.begin({
        ...(planned === null ? {} : { planned }),
        id: record.runId,
        startedBy: record.startedBy,
        startedFrom: start?.window ?? null,
        startedAt: record.startedAt,
        scope: record.scope,
        choices: {
          sensors: record.sensors,
          describe: record.describe,
          suites: record.suites,
        },
      });
    }

    for (const report of read.reports) {
      this.apply(report);
    }

    this.cursor = { runId: record.runId, offset: read.offset };
    this.reconcile(read, record);

    if (read.kind === "killed") {
      this.settleKilled(record);
    }
  }

  private apply(report: RunReport): void {
    if (this.run === null) {
      return;
    }

    if (report.kind === "unreadable") {
      this.unreadableReports += 1;

      return;
    }

    try {
      this.run = this.run.apply(report, this.deps.clock.awake());

      if (report.kind === "plugin-result") {
        this.results = this.results.reported(
          report.name,
          report.at,
          report.result,
        );
      }
    } catch (error) {
      if (error instanceof InvalidEntity) {
        this.unreadableReports += 1;

        return;
      }

      throw error;
    }
  }

  private reconcile(read: ActiveRunRead, record: MarkerFacts): void {
    if (this.run === null || !this.run.active) {
      return;
    }

    if (read.kind === "killed") {
      this.killedRunning = this.run.running();
      this.run = this.run.stopped(record.endedAt, this.deps.clock.awake());

      return;
    }

    if (read.kind === "ended") {
      this.apply({
        kind: "ended",
        end: {
          state: record.phase as "finished" | "failed" | "stopped" | "refused",
          endedAt: record.endedAt,
          exit: record.exit,
          gaps: record.gaps,
          failure: record.failure,
          ran: record.ran,
        },
      });

      return;
    }

    if (record.phase === "running" && this.run.state === "checking") {
      this.apply({ kind: "running" });
    }
  }

  private settleKilled(record: MarkerFacts): void {
    if (this.settled.has(record.runId)) {
      return;
    }

    const progress: Settling =
      this.settling !== null && this.settling.runId === record.runId
        ? this.settling
        : { runId: record.runId, log: false, marker: false };

    this.settling = progress;

    try {
      if (!progress.log) {
        this.deps.runLog.settleKilled(this.root, {
          runId: record.runId,
          startedAt: record.startedAt,
          startedBy: record.startedBy,
          running: this.killedRunning,
        });
        progress.log = true;
      }

      if (!progress.marker) {
        this.deps.active.settleKilled(this.root, record);
        progress.marker = true;
      }

      this.settled.add(record.runId);
    } catch {
      return;
    }
  }

  private readRegistry(): void {
    try {
      const inEffect = this.deps.catalog.sensorsInEffect();
      const key = JSON.stringify(inEffect);
      const folders = this.deps.catalog.unreadableFolders();

      this.registered = [...new Set(inEffect.map(({ name }) => name))];

      if (this.installed === null || key !== this.catalogNames) {
        const read = factsOf(this.deps.catalog.readInstalled());
        const missing = this.registered.filter(
          (name) => !read.readable.has(name) && !read.unreadable.has(name),
        );

        if (folders.length > 0 && missing.length > 0) {
          if (this.installed === null) {
            throw new Error(
              `the plugin folders ${folders.join(", ")} cannot be read`,
            );
          }
        } else {
          this.installed = read;
          this.catalogNames = key;
        }
      }
    } catch (error) {
      this.catalogNames = null;
      this.registry = this.registry.unreadable(
        reasonOf(error),
        this.registered,
      );

      return;
    }

    this.registry = SensorRegistry.read(
      this.registered,
      this.installed as InstalledFacts,
    );
  }

  private readStructureModifiedMs(): number | null {
    if (this.structureDocument === null) {
      return null;
    }

    try {
      return this.deps.findings.modifiedMs(this.root, "structure");
    } catch {
      return null;
    }
  }

  private readResults(): void {
    let stored: StoredFindings[];

    try {
      stored = this.deps.findings.readAll(this.root);
    } catch {
      return;
    }

    const structure = stored.find((one) => one.name === "structure");

    this.structureDocument =
      structure !== undefined && structure.status !== "invalid"
        ? structure.document
        : null;
    this.structureModifiedMs = this.readStructureModifiedMs();

    const invalidOverlays = this.readOverlays();
    const unreadable = unreadableFindingsOf(stored);
    const wanted = new Set(this.registered);
    const fresh = new Map<string, ResultEntry>();
    const facts = new Map<string, StoredFacts>();

    for (const one of stored) {
      if (one.name !== ANALYSIS_KEY || one.status === "invalid") {
        facts.set(
          one.name,
          unreadable.has(one.name) || one.status === "invalid"
            ? { unreadable: true }
            : {
                unreadable: false,
                ...(one.document.inputs === undefined
                  ? {}
                  : { inputs: one.document.inputs }),
                ...(one.document.tests === undefined
                  ? {}
                  : { tests: one.document.tests }),
              },
        );
      }

      if (!wanted.has(one.name)) {
        continue;
      }

      if (one.status === "invalid") {
        if (unreadable.has(one.name)) {
          this.results = this.results.findingsFlaggedUnreadable(one.name);
        }

        continue;
      }

      const { document } = one;
      const at = { commit: document.commit, modified: document.modified };
      const result = {
        findings: `findings:${one.name}`,
        overlay: this.overlayNames.has(one.name) ? `overlay:${one.name}` : null,
        inputsDigest:
          document.inputs === undefined
            ? null
            : ResultSet.inputsDigestOf(document.inputs),
        testsDigest: document.tests ?? null,
        reportedAt: document.reportedAt ?? null,
        inputs: document.inputs ?? null,
      };

      const entry: ResultEntry = {
        at,
        result: {
          ...result,
          findingsUnreadable: false,
          overlayUnreadable: false,
        },
      };

      const previous = this.storedAt.get(one.name);

      if (previous !== undefined) {
        this.results = this.results.without(one.name, previous);
      }

      this.storedAt.set(one.name, at);
      this.results = this.results.reported(one.name, at, result);
      fresh.set(one.name, entry);
    }

    this.storedFacts = facts;
    this.replaceFinished(fresh);

    for (const name of invalidOverlays) {
      this.results = this.results.overlayFlaggedUnreadable(name);
    }

    this.readCommitResults(wanted);
  }

  private readCommitResults(wanted: ReadonlySet<string>): void {
    let commits: CommitResults[];

    try {
      commits = this.deps.findings.readCommits(this.root);
    } catch {
      return;
    }

    const seen = new Set<string>();

    for (const { commit, stored, overlays } of commits) {
      const unreadable = unreadableFindingsOf(stored);
      const overlayNames = new Set(
        overlays.filter((one) => one.status === "read").map((one) => one.name),
      );

      for (const one of stored) {
        if (!wanted.has(one.name)) {
          continue;
        }

        const at: ResultAt = { commit, modified: false };
        const key = `${one.name}\u0000${commit}`;
        const working = this.storedAt.get(one.name);

        if (
          working !== undefined &&
          working.commit === commit &&
          !working.modified
        ) {
          continue;
        }

        seen.add(key);
        this.commitEntries.set(key, { name: one.name, at });

        if (one.status === "invalid") {
          if (unreadable.has(one.name)) {
            this.results = this.results.findingsFlaggedUnreadableAt(
              one.name,
              at,
            );
          }

          continue;
        }

        const { document } = one;

        this.results = this.results.reported(one.name, at, {
          findings: `findings:${one.name}@${commit}`,
          overlay: overlayNames.has(one.name)
            ? `overlay:${one.name}@${commit}`
            : null,
          inputsDigest:
            document.inputs === undefined
              ? null
              : ResultSet.inputsDigestOf(document.inputs),
          testsDigest: document.tests ?? null,
          reportedAt: document.reportedAt ?? null,
          inputs: document.inputs ?? null,
        });
      }
    }

    for (const [key, { name, at }] of [...this.commitEntries]) {
      if (!seen.has(key)) {
        this.results = this.results.without(name, at);
        this.commitEntries.delete(key);
      }
    }
  }

  private readOverlays(): string[] {
    let stored: StoredOverlay[];

    try {
      stored = this.deps.findings.readOverlays(this.root);
    } catch {
      return [];
    }

    this.overlayNames = new Set(stored.map((one) => one.name));

    return stored
      .filter((one) => one.status === "invalid")
      .map((one) => one.name);
  }

  private readInputs(): void {
    let configHash: string;

    try {
      configHash = this.deps.config.text(this.root).hash;

      this.inputsDigest = [
        this.deps.policy.text(this.root).hash,
        configHash,
        this.deps.baseline.hash(this.root),
      ].join(":");
    } catch {
      return;
    }

    if (configHash === this.configHash) {
      return;
    }

    try {
      this.structureSettings = this.deps.config.structureSettings(this.root);
    } catch {
      this.structureSettings = DEFAULT_STRUCTURE_SETTINGS;
    }

    this.configHash = configHash;
  }

  private readPlanInputs(): void {
    try {
      const structure = this.structureOf();
      const hashes =
        structure === null
          ? "none"
          : ResultSet.inputsDigestOf(
              Object.fromEntries(structure.scannedHashes()),
            );

      this.planInputs = [
        this.deps.responsibilities.hash(this.root),
        hashes,
      ].join(":");
    } catch {
      return;
    }
  }

  private readDescriptions(): void {
    const key = [this.planInputs, this.configHash, this.installedReads].join(
      ":",
    );

    if (key !== this.descriptionsKey) {
      this.descriptionsKey = key;

      try {
        this.descriptionLines = this.deps.descriptions.read(this.root);
      } catch {
        this.descriptionLines = { kind: "unread" };
      }
    }

    this.descriptions = descriptionsAfterEdits(
      this.descriptionLines,
      this.editedPaths(),
    );
  }

  private replaceFinished(fresh: ReadonlyMap<string, ResultEntry>): void {
    const run = this.run;

    if (run === null || run.scope.kind !== "working-tree") {
      return;
    }

    for (const plugin of run.plugins) {
      const key = `${run.id}:${plugin.name}`;
      const entry = fresh.get(plugin.name);

      if (
        plugin.state !== "finished" ||
        this.finishedSeen.has(key) ||
        entry === undefined
      ) {
        continue;
      }

      this.finishedSeen.add(key);
      this.results = this.results.replaced(plugin.name, run, [entry]);
    }
  }

  private currentTestsDigest(): string | null {
    if (this.testsDigest !== undefined) {
      return this.testsDigest;
    }

    let digest: string | null;

    try {
      digest = this.deps.currentTests.digest(this.root);
    } catch {
      return this.lastGoodTestsDigest;
    }

    if (digest === null && this.unknownDigestReads < UNKNOWN_DIGEST_READS) {
      this.unknownDigestReads += 1;

      return this.lastGoodTestsDigest;
    }

    if (digest !== this.lastGoodTestsDigest) {
      this.digestChanges += 1;
    }

    this.testsDigest = digest;
    this.lastGoodTestsDigest = digest;

    return digest;
  }

  private structureOf(): Repository | null {
    try {
      return this.deps.structure.exists(this.root)
        ? this.deps.structure.read(this.root)
        : null;
    } catch {
      return null;
    }
  }

  testsDigestChanges(): number {
    return this.digestChanges;
  }

  readTestsDigest(): void {
    this.digestVerified = false;
    this.testsDigest = undefined;
    this.unknownDigestReads = 0;
    this.freshnessKey = null;
    this.currentTestsDigest();
  }

  verifyTestsDigest(): void {
    this.digestVerified = true;
    this.refresh();
  }

  workingTreeChanged(): void {
    this.testsDigest = undefined;
    this.unknownDigestReads = 0;
    this.freshnessKey = null;
    this.refresh();
  }

  private workingEntries(name: string): ResultEntry[] {
    const entries = this.results.of(name);
    const stored = this.storedAt.get(name);

    if (stored === undefined) {
      return entries;
    }

    const held = entries.filter(
      ({ at }) =>
        at.commit === stored.commit && at.modified === stored.modified,
    );

    return held.length === 0 ? entries : held;
  }

  private editedPaths(): string[] {
    return [
      ...new Set((this.scan?.changes.files ?? []).map((file) => file.path)),
    ].sort();
  }

  private addedPaths(): string[] {
    return [
      ...new Set(
        (this.scan?.changes.files ?? [])
          .filter((file) => file.kind === "added")
          .map((file) => file.path),
      ),
    ].sort();
  }

  private workOutFreshness(): void {
    if (!this.digestVerified) {
      return;
    }

    const currentTests = this.currentTestsDigest();
    const edited = this.editedPaths();
    const added = this.addedPaths();
    const key = JSON.stringify([
      currentTests,
      edited,
      added,
      this.registered,
      this.results.view(this.registered),
      this.run?.id ?? null,
      this.run?.state ?? null,
      [...this.storedFacts],
      this.registry.entries.map(({ name, registered, manifest }) => [
        name,
        registered,
        manifest === null,
      ]),
    ]);

    if (key === this.freshnessKey) {
      return;
    }

    const structure = this.structureOf();
    const next = new Map<string, ResultFreshness>();

    for (const name of this.registered) {
      const scoped =
        this.registry.entries.find((entry) => entry.name === name)?.manifest
          ?.scoped ?? false;

      next.set(
        name,
        workOutFreshness(
          this.workingEntries(name),
          structure,
          scoped,
          currentTests,
          edited,
          added,
        ),
      );
    }

    this.freshness = next;
    this.rows = this.workOutRows(
      structure ?? Repository.empty,
      currentTests,
      edited,
      added,
    );
    this.freshnessKey = key;
  }

  private brokenSensors() {
    return this.registry.catalog.state === "read"
      ? this.registry.entries.filter(
          ({ registered, manifest }) => registered && manifest === null,
        )
      : [];
  }

  private workOutRows(
    structure: Repository,
    currentTests: string | null,
    edited: readonly string[],
    added: readonly string[],
  ): Record<string, SensorRowState> {
    const rows: Record<string, SensorRowState> = {};
    const scope = freshnessScope(
      [...structure.scannedHashes().keys()],
      structure,
      buildFreshness(structure, currentTests),
      edited,
      added,
    );
    const registered = new Set(this.registered);
    const broken = new Set(this.brokenSensors().map(({ name }) => name));
    const names = new Set([
      ...this.registry.entries
        .map(({ name }) => name)
        .filter((name) => name !== ANALYSIS_KEY),
      ...this.storedFacts.keys(),
    ]);

    for (const name of [...names].sort()) {
      const stored = this.storedFacts.get(name);

      const scoped =
        this.registry.entries.find((entry) => entry.name === name)?.manifest
          ?.scoped ?? false;
      const measured: Measured | null =
        stored === undefined || stored.unreadable === true
          ? null
          : {
              ...(stored.inputs === undefined ? {} : { inputs: stored.inputs }),
              ...(stored.tests === undefined ? {} : { tests: stored.tests }),
            };

      rows[name] = sensorRowStateOf({
        scanned: scope.scanned,
        registered: registered.has(name),
        unreadable: stored?.unreadable === true || broken.has(name),
        read: stored !== undefined && !stored.unreadable && !broken.has(name),
        stale: measured !== null && sensorStale(scope, measured, scoped),
      });
    }

    return rows;
  }

  private publish(): void {
    const state: RepositoryState = {
      repository: this.root,
      revision: 0,
      registry: this.registry.view(),
      run: this.run === null ? null : this.run.view(),
      results: this.results.view(this.registered),
      freshness: Object.fromEntries(
        this.registered.map((name) => [
          name,
          (this.freshness.get(name) ?? ResultFreshness.checking()).view(),
        ]),
      ),
      unreadableReports: this.unreadableReports,
      inputsDigest: this.inputsDigest,
      planInputsDigest: this.planInputs,
      analysis: this.analysis,
      rows: this.rows,
      unreadable: Object.fromEntries(
        this.brokenSensors().flatMap(({ name, reason }) =>
          reason === null ? [] : [[name, reason]],
        ),
      ),
      outcomes: this.outcomes,
      earlierFailure: this.earlierFailure,
      structure: structureRowStateOf(this.scan),
      descriptions: this.descriptions,
      work: workOf(
        this.run?.view() ?? null,
        this.run !== null && this.analysisRun === this.run.id,
        this.pendingStart,
      ),
    };
    const text = JSON.stringify(state);

    if (text === this.serialised) {
      return;
    }

    this.serialised = text;
    this.revision += 1;
    this.published = { ...state, revision: this.revision };

    for (const listener of [...this.listeners]) {
      listener(this.published);
    }
  }
}
