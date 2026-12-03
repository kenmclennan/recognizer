import type { Repository } from "../repository.js";
import type { AccumulatedDocument } from "../run/accumulated-document.value-object.js";
import type { Measured } from "../run/scan-plan.value-object.js";
import type { SensorFindings } from "../sensing/sensor-findings.value-object.js";
import type { CommitId } from "../shared/commit-id.value-object.js";
import type { PluginName } from "../shared/plugin-name.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunScope } from "../shared/run-scope.value-object.js";
import type { DocumentCommit } from "./document-commit.value-object.js";
import type { Finding } from "./finding.entity.js";
import type { FindingsFile } from "./findings-file.value-object.js";
import type {
  AccumulatedOverlay,
  Overlay,
} from "./reported-overlay.value-object.js";
import type { UnitCache } from "./unit-cache.value-object.js";

export type StoredFindings =
  | { name: string; status: "read"; document: SensorFindings }
  | { name: string; status: "invalid"; reason: string };

export type StoredOverlay =
  | { name: string; status: "read"; overlay: Overlay }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "refused"; reason: string };

export interface StructureOverlayInput {
  readonly commit: string;
  readonly modified: boolean;
  readonly repository: Repository;
  readonly complexity: Record<string, number> | null;
  readonly functionLength: Record<string, number>;
  readonly duplication: Finding[] | null;
}

export interface UnitCacheRead {
  readonly cache: UnitCache;
  readonly problem: string | null;
}

export interface UnitCacheWrite {
  readonly problem: string | null;
}

export interface ReportedFindings {
  readonly name: string;
  readonly version: string;
  readonly commit: string;
  readonly modified: boolean;
  readonly reportedAt: number;
  readonly findings: unknown;
  readonly inputs: Record<string, string>;
}

export type SettleEnding = "complete" | "checkpoint";

export type CompletedRun =
  | { status: "stored" }
  | { status: "absent" }
  | { status: "invalid"; reason: string };

export interface CommitResults {
  readonly commit: string;
  readonly stored: StoredFindings[];
  readonly overlays: StoredOverlay[];
}

export interface FindingsRepository {
  findingsPath(
    root: RepositoryRoot,
    sensor: PluginName,
    scope?: RunScope,
  ): FindingsFile;
  readDocument(root: RepositoryRoot, sensor: PluginName): SensorFindings;
  measuredOf(root: RepositoryRoot, sensor: PluginName): Measured | null;
  discardAnalysis(root: RepositoryRoot, off: boolean): void;
  readAll(root: RepositoryRoot): StoredFindings[];
  readOverlays(root: RepositoryRoot): StoredOverlay[];
  readStructure(root: RepositoryRoot): SensorFindings | null;
  builtInSensor(): PluginName;
  modifiedMs(root: RepositoryRoot, sensor: PluginName): number | null;
  save(root: RepositoryRoot, document: SensorFindings): void;
  remove(root: RepositoryRoot, sensor: PluginName): void;
  readUnitCache(root: RepositoryRoot): UnitCacheRead;
  writeUnitCache(root: RepositoryRoot, cache: UnitCache): UnitCacheWrite;
  saveStructureOverlay(
    root: RepositoryRoot,
    input: StructureOverlayInput,
  ): void;
  documentOfReport(report: ReportedFindings): SensorFindings;
  documentOfAccumulated(
    document: AccumulatedDocument,
    expected: { name: string; commit: string },
  ): SensorFindings;
  stage(
    root: RepositoryRoot,
    scope: RunScope,
    document: SensorFindings,
    overlay: AccumulatedOverlay | null,
  ): void;
  settle(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    ending: SettleEnding,
  ): "replaced" | "kept";
  promote(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    commit: DocumentCommit,
  ): "promoted" | "discarded" | "absent";
  conclude(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    commit: DocumentCommit,
  ): CompletedRun;
  readCommits(root: RepositoryRoot): CommitResults[];
  removeCommit(root: RepositoryRoot, commit: CommitId): void;
}
