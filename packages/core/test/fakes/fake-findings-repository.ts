import type {
  AccumulatedDocument,
  AccumulatedOverlay,
  CommitResults,
  CompletedRun,
  FindingsRepository,
  Measured,
  Overlay,
  ReportedFindings,
  RunScope,
  SensorFindings,
  SettleEnding,
  StoredFindings,
  StoredOverlay,
  StructureOverlayInput,
  UnitCache,
  UnitCacheRead,
} from "../../src/index.js";
import { checkpointReplaces, isCheckpoint } from "../../src/index.js";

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
  unitCache: UnitCache = {};

  stamp(name: string, ms: number | null): void {
    this.stamps.set(name, ms);
  }

  modifiedMs(_root: string, sensor: string): number | null {
    const held = this.stamps.get(sensor);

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

  findingsPath(root: string, sensor: string, scope?: RunScope): string {
    return scope?.kind === "commit"
      ? `${root}/.recognizer/cache/commits/${scope.commit}/findings/${sensor}.json`
      : `${root}/.recognizer/cache/findings/${sensor}.json`;
  }

  readDocument(_root: string, sensor: string): SensorFindings {
    const held = this.stored.get(sensor);

    if (held?.status !== "read") {
      throw new Error(`no findings document for ${sensor}`);
    }

    return held.document;
  }

  measuredOf(root: string, sensor: string): Measured | null {
    return this.measured.get(`${root}::${sensor}`) ?? null;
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

  readStructure(): SensorFindings | null {
    const held = this.stored.get("structure");

    return held?.status === "read" ? held.document : null;
  }

  save(_root: string, document: SensorFindings): void {
    this.saved.push(document);
    this.stored.set(document.sensor.name, {
      name: document.sensor.name,
      status: "read",
      document,
    });
  }

  remove(_root: string, sensor: string): void {
    this.removed.push(sensor);
    this.stored.delete(sensor);
    this.storedOverlays.delete(sensor);
  }

  readUnitCache(): UnitCacheRead {
    return { cache: this.unitCache, problem: null };
  }

  writeUnitCache(_root: string, cache: UnitCache): string | null {
    this.unitCache = cache;

    return null;
  }

  saveStructureOverlay(_root: string, input: StructureOverlayInput): void {
    this.overlays.push(input);
  }

  documentOfReport(report: ReportedFindings): SensorFindings {
    return {
      sensor: { name: report.name, version: report.version },
      commit: report.commit,
      modified: report.modified,
      settings: {},
      reportedAt: report.reportedAt,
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
    _root: string,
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
    _root: string,
    scope: RunScope,
    name: string,
    ending: SettleEnding,
  ): "replaced" | "kept" {
    const key = `${scopeKey(scope)}::${name}`;
    const staged = this.staged.get(key);

    if (staged === undefined) {
      return "kept";
    }

    this.staged.delete(key);

    if (ending === "checkpoint") {
      const held =
        scope.kind === "commit"
          ? this.commits.get(scope.commit)?.stored.get(name)
          : this.stored.get(name);
      const existing = held?.status === "read" ? held.document : null;

      if (!checkpointReplaces(existing, staged.document)) {
        return "kept";
      }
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

      return "replaced";
    }

    this.stored.set(name, stored);

    if (overlay !== undefined) {
      this.storedOverlays.set(name, overlay);
    }

    return "replaced";
  }

  promote(
    _root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): "promoted" | "discarded" | "absent" {
    const key = `${scopeKey(scope)}::${name}`;
    const staged = this.staged.get(key);

    if (staged === undefined) {
      return "absent";
    }

    this.staged.delete(key);

    const held =
      scope.kind === "commit"
        ? this.commits.get(scope.commit)?.stored.get(name)
        : this.stored.get(name);
    const existing = held?.status === "read" ? held.document : null;

    if (
      staged.document.sensor.name !== name ||
      staged.document.commit !== commit ||
      !isCheckpoint(staged.document) ||
      !checkpointReplaces(existing, staged.document)
    ) {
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
    _root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): CompletedRun {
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

  removeCommit(_root: string, commit: string): void {
    this.commits.delete(commit);
  }
}

function scopeKey(scope: RunScope): string {
  return scope.kind === "working-tree" ? "working-tree" : scope.commit;
}
