import type {
  AccumulatedDocument,
  AccumulatedOverlay,
  CommitId,
  CommitResults,
  CompletedRun,
  DocumentCommit,
  FindingsRepository,
  Measured,
  Overlay,
  ReportedFindings,
  RepositoryRoot,
  RunScope,
  SensorFindings,
  SettleEnding,
  StoredFindings,
  StoredOverlay,
  StructureOverlayInput,
  UnitCacheRead,
  UnitCacheWrite,
} from "../../src/index.js";
import {
  Checkpoint,
  FindingsFile,
  InvalidRequest,
  PluginName,
  UnitCache,
} from "../../src/index.js";

function overlayOf(
  findings: SensorFindings,
  accumulated: AccumulatedOverlay,
): Overlay {
  return {
    overlay_version: 2,
    commit: findings.commit,
    modified: findings.modified,
    producer: { name: findings.sensor.name, version: findings.sensor.version },
    metrics: accumulated.metrics as Overlay["metrics"],
    values: accumulated.values,
    inputs: findings.inputs ?? {},
    ...(findings.tests === undefined ? {} : { tests: findings.tests }),
  };
}

export class FakeFindingsRepository implements FindingsRepository {
  readonly measured = new Map<string, Measured>();
  readonly stored = new Map<string, StoredFindings>();
  readonly storedOverlays = new Map<string, StoredOverlay>();
  readonly overlays: StructureOverlayInput[] = [];
  readonly saved: SensorFindings[] = [];
  readonly removed: string[] = [];
  readonly commits = new Map<
    string,
    {
      stored: Map<string, StoredFindings>;
      overlays: Map<string, StoredOverlay>;
    }
  >();
  readonly staged = new Map<
    string,
    { document: SensorFindings; overlay: AccumulatedOverlay | null }
  >();
  readonly stamps = new Map<string, number | null>();
  unitCache: UnitCache = UnitCache.empty();

  stamp(name: string, ms: number | null): void {
    this.stamps.set(name, ms);
  }

  modifiedMs(_root: RepositoryRoot, sensor: PluginName): number | null {
    const held = this.stamps.get(sensor.value);

    return held === undefined || held === null ? null : Math.floor(held);
  }

  holdCommit(
    commit: string,
    stored: StoredFindings,
    overlay?: StoredOverlay,
  ): void {
    const held = this.commits.get(commit) ?? {
      stored: new Map(),
      overlays: new Map(),
    };

    held.stored.set(stored.name, stored);

    if (overlay !== undefined) {
      held.overlays.set(overlay.name, overlay);
    }

    this.commits.set(commit, held);
  }

  invalidate(name: string, reason = "the document is not valid"): void {
    this.stored.set(name, { name, status: "invalid", reason });
  }

  findingsPath(
    root: RepositoryRoot,
    sensor: PluginName,
    scope?: RunScope,
  ): FindingsFile {
    return FindingsFile.of(
      scope?.kind === "commit"
        ? `${root.value}/.recognizer/cache/commits/${scope.commit}/findings/${sensor.value}.json`
        : `${root.value}/.recognizer/cache/findings/${sensor.value}.json`,
    );
  }

  readDocument(_root: RepositoryRoot, sensor: PluginName): SensorFindings {
    const held = this.stored.get(sensor.value);

    if (held?.status !== "read") {
      throw new Error(`no findings document for ${sensor.value}`);
    }

    return held.document;
  }

  measuredOf(root: RepositoryRoot, sensor: PluginName): Measured | null {
    return this.measured.get(`${root.value}::${sensor.value}`) ?? null;
  }

  discardAnalysis(): void {}

  readAll(): StoredFindings[] {
    return [...this.stored.values()].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
  }

  readOverlays(): StoredOverlay[] {
    return [...this.storedOverlays.values()].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
  }

  builtInSensor(): PluginName {
    return PluginName.of("structure");
  }

  readStructure(): SensorFindings | null {
    return this.existing({ kind: "working-tree" }, "structure");
  }

  save(_root: RepositoryRoot, document: SensorFindings): void {
    this.saved.push(document);
    this.stored.set(document.sensor.name, {
      name: document.sensor.name,
      status: "read",
      document,
    });
  }

  remove(_root: RepositoryRoot, sensor: PluginName): void {
    this.removed.push(sensor.value);
    this.stored.delete(sensor.value);
    this.storedOverlays.delete(sensor.value);
  }

  readUnitCache(): UnitCacheRead {
    return { cache: this.unitCache, problem: null };
  }

  writeUnitCache(_root: RepositoryRoot, cache: UnitCache): UnitCacheWrite {
    this.unitCache = cache;

    return { problem: null };
  }

  saveStructureOverlay(
    _root: RepositoryRoot,
    input: StructureOverlayInput,
  ): void {
    this.overlays.push(input);
  }

  documentOfReport(report: ReportedFindings): SensorFindings {
    return {
      sensor: { name: report.name, version: report.version },
      commit: report.commit,
      modified: report.modified,
      settings: {},
      reportedAt: new Date(report.reportedAt).toISOString(),
      findings: [],
      inputs: report.inputs,
    };
  }

  documentOfAccumulated(
    document: AccumulatedDocument,
    expected: { name: string; commit: string },
  ): SensorFindings {
    if (document.sensor.name !== expected.name) {
      throw new Error(
        `findings are for ${document.sensor.name}, not ${expected.name}`,
      );
    }

    if (document.commit !== expected.commit) {
      throw new Error(
        `findings are for commit ${document.commit}, not ${expected.commit}`,
      );
    }

    const { findings_version: _version, ...facts } = document;

    return { ...facts, findings: [] } as unknown as SensorFindings;
  }

  stage(
    _root: RepositoryRoot,
    scope: RunScope,
    document: SensorFindings,
    overlay: AccumulatedOverlay | null,
  ): void {
    this.staged.set(`${scopeKey(scope)}::${document.sensor.name}`, {
      document,
      overlay,
    });
  }

  settle(
    _root: RepositoryRoot,
    scope: RunScope,
    plugin: PluginName,
    ending: SettleEnding,
  ): "replaced" | "kept" {
    const name = plugin.value;
    const key = `${scopeKey(scope)}::${name}`;
    const staged = this.staged.get(key);

    if (staged === undefined) {
      return "kept";
    }

    if (ending === "checkpoint") {
      const existing = this.existing(scope, name);

      this.staged.delete(key);

      if (!new Checkpoint(staged.document).replaces(existing)) {
        return "kept";
      }
    }

    this.staged.delete(key);

    const stored: StoredFindings = {
      name,
      status: "read",
      document: staged.document,
    };
    const overlay: StoredOverlay | undefined =
      staged.overlay === null
        ? undefined
        : {
            name,
            status: "read",
            overlay: overlayOf(staged.document, staged.overlay),
          };

    if (scope.kind === "commit") {
      this.holdCommit(scope.commit, stored, overlay);

      return "replaced";
    }

    this.stored.set(name, stored);

    if (overlay !== undefined) {
      this.storedOverlays.set(name, overlay);
    }

    return "replaced";
  }

  promote(
    _root: RepositoryRoot,
    scope: RunScope,
    plugin: PluginName,
    at: DocumentCommit,
  ): "promoted" | "discarded" | "absent" {
    const name = plugin.value;
    const commit = at.value;
    const key = `${scopeKey(scope)}::${name}`;
    const staged = this.staged.get(key);

    if (staged === undefined) {
      return "absent";
    }

    if (
      staged.document.sensor.name !== name ||
      staged.document.commit !== commit ||
      !new Checkpoint(staged.document).isCheckpoint()
    ) {
      this.staged.delete(key);

      return "discarded";
    }

    const existing = this.existing(scope, name);

    this.staged.delete(key);

    if (!new Checkpoint(staged.document).replaces(existing)) {
      return "discarded";
    }

    const stored: StoredFindings = {
      name,
      status: "read",
      document: staged.document,
    };
    const overlay: StoredOverlay | undefined =
      staged.overlay === null
        ? undefined
        : {
            name,
            status: "read",
            overlay: overlayOf(staged.document, staged.overlay),
          };

    if (scope.kind === "commit") {
      this.holdCommit(scope.commit, stored, overlay);

      return "promoted";
    }

    this.stored.set(name, stored);

    if (overlay !== undefined) {
      this.storedOverlays.set(name, overlay);
    }

    return "promoted";
  }

  conclude(
    _root: RepositoryRoot,
    scope: RunScope,
    plugin: PluginName,
    at: DocumentCommit,
  ): CompletedRun {
    const name = plugin.value;
    const commit = at.value;
    const key = `${scopeKey(scope)}::${name}`;
    const staged = this.staged.get(key);

    if (staged === undefined) {
      return { status: "absent" };
    }

    this.staged.delete(key);

    if (staged.document.sensor.name !== name) {
      return {
        status: "invalid",
        reason: `findings are for ${staged.document.sensor.name}, not ${name}`,
      };
    }

    if (staged.document.commit !== commit) {
      return {
        status: "invalid",
        reason: `findings are for commit ${staged.document.commit}, not ${commit}`,
      };
    }

    const stored: StoredFindings = {
      name,
      status: "read",
      document: staged.document,
    };

    if (scope.kind === "commit") {
      this.holdCommit(scope.commit, stored);
    } else {
      this.stored.set(name, stored);
    }

    return { status: "stored" };
  }

  readCommits(): CommitResults[] {
    return [...this.commits.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([commit, held]) => ({
        commit,
        stored: [...held.stored.values()],
        overlays: [...held.overlays.values()],
      }));
  }

  removeCommit(_root: RepositoryRoot, commit: CommitId): void {
    this.commits.delete(commit.value);
  }

  private existing(scope: RunScope, name: string): SensorFindings | null {
    const held =
      scope.kind === "commit"
        ? this.commits.get(scope.commit)?.stored.get(name)
        : this.stored.get(name);

    if (held?.status === "invalid") {
      throw new InvalidRequest([
        `${name} is not a findings document: ${held.reason}; fix or remove it`,
      ]);
    }

    return held?.status === "read" ? held.document : null;
  }
}

function scopeKey(scope: RunScope): string {
  return scope.kind === "working-tree" ? "working-tree" : scope.commit;
}
