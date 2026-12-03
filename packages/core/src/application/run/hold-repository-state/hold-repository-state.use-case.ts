import { KindPattern } from "../../../domain/analysis/finding-groups.value-object.js";
import type {
  CommitResults,
  FindingsRepository,
  StoredFindings,
  StoredOverlay,
} from "../../../domain/analysis/findings.repository.js";
import { Freshness } from "../../../domain/analysis/freshness.value-object.js";
import type { TestsDigest } from "../../../domain/analysis/tests-digest.value-object.js";
import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { PolicyRepository } from "../../../domain/configuration/policy.repository.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import type { BaselineRepository } from "../../../domain/history/baseline.repository.js";
import { InvalidEntity } from "../../../domain/invalid-entity.js";
import type { InstalledRead } from "../../../domain/plugins/installed-sensors.value-object.js";
import { Repository } from "../../../domain/repository.js";
import type {
  ActiveRunRead,
  ActiveRunRepository,
  MarkerFacts,
  ReadCursor,
} from "../../../domain/run/active-run.repository.js";
import type { CurrentTests } from "../../../domain/run/current-tests.port.js";
import {
  DescriptionLineRules,
  type DescriptionLines,
} from "../../../domain/run/description-lines.value-object.js";
import {
  type EarlierFailure,
  EarlierFailures,
} from "../../../domain/run/earlier-failure.value-object.js";
import { HeldResults } from "../../../domain/run/held-results.value-object.js";
import {
  type PluginOutcome,
  PluginOutcomes,
} from "../../../domain/run/plugin-outcome.value-object.js";
import {
  PublishedLimitRules,
  type PublishedLimits,
} from "../../../domain/run/published-limits.value-object.js";
import { ResultFreshness } from "../../../domain/run/result-freshness.value-object.js";
import {
  type ResultAt,
  type ResultEntry,
  ResultSet,
} from "../../../domain/run/result-set.entity.js";
import { Run, type RunReport } from "../../../domain/run/run.entity.js";
import type { RunLogRepository } from "../../../domain/run/run-log.repository.js";
import {
  type PendingStart,
  RunningWorkRules,
} from "../../../domain/run/running-work.value-object.js";
import type { Measured } from "../../../domain/run/scan-plan.value-object.js";
import {
  type InstalledFacts,
  type ManifestFacts,
  SensorRegistry,
} from "../../../domain/run/sensor-registry.entity.js";
import {
  NO_STRUCTURE_CHANGES,
  type StructureRowChanges,
  StructureRowStates,
} from "../../../domain/run/structure-row-state.value-object.js";
import { UnreadableFindings } from "../../../domain/run/unreadable-findings.value-object.js";
import type { RepositoryState } from "../../../domain/run/working-result.value-object.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import { FreshnessScope } from "../../../domain/sensing/sensor-freshness.value-object.js";
import {
  SensorRowFacts,
  type SensorRowState,
} from "../../../domain/sensing/sensor-row-state.value-object.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  type StructureSettings,
} from "../../../domain/structure-settings.js";
import type {
  HoldRepositoryState,
  StateListener,
} from "./hold-repository-state.port.js";

export interface RepositoryStateDependencies {
  active: ActiveRunRepository;
  runLog: RunLogRepository;
  config: ConfigRepository;
  catalog: Pick<
    SensorCatalog,
    "sensorsInEffect" | "unreadableFolders" | "readInstalled"
  >;
  findings: FindingsRepository;
  structure: StructureRepository;
  policy: PolicyRepository;
  baseline: BaselineRepository;
  responsibilities: ResponsibilitiesRepository;
  descriptions: { read(root: RepositoryRoot): DescriptionLines };
  currentTests: CurrentTests;
  clock: Clock;
}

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

export class HoldRepositoryStateUseCase implements HoldRepositoryState {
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
  private limits: PublishedLimits = PublishedLimitRules.of(
    DEFAULT_STRUCTURE_SETTINGS,
  ).limits();
  private structureSettings: StructureSettings | "off" =
    DEFAULT_STRUCTURE_SETTINGS;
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

  constructor(
    readonly root: RepositoryRoot,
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
    this.installedReads += 1;
    this.refresh();
  }

  refresh(): void {
    const viewBefore = this.run?.view() ?? null;

    this.readRun();

    if (this.outcomesPrimed) {
      this.outcomes = PluginOutcomes.of(this.outcomes).after(
        viewBefore,
        this.run?.view() ?? null,
        this.deps.clock.now(),
      );
    }

    this.earlierFailure = EarlierFailures.of(this.earlierFailure).after(
      viewBefore,
      this.run?.view() ?? null,
    );

    this.outcomesPrimed = true;

    this.readRegistry();
    this.readResults();
    this.readInputs();
    this.readPlanInputs();
    this.readDescriptions();
    this.limits = PublishedLimitRules.of(this.structureSettings).limits();
    this.workOutFreshness();
    this.publish();
  }

  private readRun(): void {
    let read: ActiveRunRead;

    try {
      read = this.deps.active.read(this.root, this.cursor);
    } catch (error) {
      read = {
        kind: "unreadable",
        reason: HoldRepositoryStateUseCase.reasonOf(error),
      };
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
        const read = HoldRepositoryStateUseCase.factsOf(
          this.deps.catalog.readInstalled(),
        );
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
        HoldRepositoryStateUseCase.reasonOf(error),
        this.registered,
      );

      return;
    }

    this.registry = SensorRegistry.read(
      this.registered,
      this.installed as InstalledFacts,
    );
  }

  private readResults(): void {
    let stored: StoredFindings[];
    let overlays: StoredOverlay[];

    try {
      stored = this.deps.findings.readAll(this.root);
      overlays = this.deps.findings.readOverlays(this.root);
    } catch {
      return;
    }

    const invalidOverlays = this.invalidOverlays(overlays);
    const unreadable = UnreadableFindings.of(stored).names();
    const wanted = new Set(this.registered);
    const fresh = new Map<string, ResultEntry>();
    const facts = new Map<string, StoredFacts>();

    for (const one of stored) {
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
      const unreadable = UnreadableFindings.of(stored).names();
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

  private invalidOverlays(stored: StoredOverlay[]): string[] {
    this.overlayNames = new Set(stored.map((one) => one.name));

    return stored
      .filter((one) => one.status === "invalid")
      .map((one) => one.name);
  }

  private readInputs(): void {
    const root = this.root;
    let configHash: string | null;

    try {
      configHash = this.deps.config.load(root).hash;

      this.inputsDigest = [
        this.deps.policy.load(root).hash,
        configHash,
        this.deps.baseline.digest(root).value,
      ].join(":");
    } catch {
      return;
    }

    if (configHash === this.configHash) {
      return;
    }

    try {
      this.structureSettings = this.deps.config.structureSettings(root);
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
        this.deps.responsibilities.digest(this.root).value,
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

    this.descriptions = DescriptionLineRules.of(
      this.descriptionLines,
    ).afterEdits(this.editedPaths());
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

    let read: TestsDigest;

    try {
      read = this.deps.currentTests.digest(this.root);
    } catch {
      return this.lastGoodTestsDigest;
    }

    if (read.isUnreadable()) {
      return this.lastGoodTestsDigest;
    }

    const digest = read.value();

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
    return this.deps.structure.exists(this.root.value)
      ? this.deps.structure.read(this.root.value)
      : null;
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

    let structure: Repository | null;

    try {
      structure = this.structureOf();
    } catch {
      return;
    }

    const next = new Map<string, ResultFreshness>();

    for (const name of this.registered) {
      const scoped =
        this.registry.entries.find((entry) => entry.name === name)?.manifest
          ?.scoped ?? false;

      next.set(
        name,
        new HeldResults(this.workingEntries(name)).freshness(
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
    const scope = FreshnessScope.of(
      [...structure.scannedHashes().keys()],
      structure,
      new Freshness(structure, currentTests),
      edited,
      added,
    );
    const registered = new Set(this.registered);
    const broken = new Set(this.brokenSensors().map(({ name }) => name));
    const names = new Set([
      ...this.registry.entries.map(({ name }) => name),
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

      rows[name] = new SensorRowFacts(
        registered.has(name),
        stored?.unreadable === true || broken.has(name),
        measured,
        scoped,
      ).stateWithin(scope);
    }

    return rows;
  }

  private publish(): void {
    const state: RepositoryState = {
      repository: this.root.value,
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
      limits: this.limits,
      rows: this.rows,
      unreadable: Object.fromEntries(
        this.brokenSensors().flatMap(({ name, reason }) =>
          reason === null ? [] : [[name, reason]],
        ),
      ),
      outcomes: this.outcomes,
      earlierFailure: this.earlierFailure,
      structure: StructureRowStates.of(this.scan).state(),
      descriptions: this.descriptions,
      work: RunningWorkRules.of(
        this.run?.view() ?? null,
        this.pendingStart,
      ).work(),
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

  private static reasonOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private static factsOf(read: InstalledRead): InstalledFacts {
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
          groupKey: new KindPattern(entry.kind).groupKey(),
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
}
