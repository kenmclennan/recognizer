import type { AccumulatedDocument } from "./accumulated-document.js";
import type { Finding } from "./finding.js";
import type { AccumulatedOverlay, Overlay } from "./reported-overlay.js";
import type { Repository } from "./repository.js";
import type { Measured } from "./scan-plan.js";
import type { SensorFindings } from "./sensor-findings.js";
import type { RunScope } from "./shared/run-scope.value-object.js";
import type { UnitCache } from "./unit-cache.js";

export type StoredFindings =
  | { name: string; status: "read"; document: SensorFindings }
  | { name: string; status: "invalid"; reason: string };

export type StoredOverlay =
  | { name: string; status: "read"; overlay: Overlay }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "refused"; reason: string };

export interface StructureOverlayInput {
  commit: string;
  modified: boolean;
  repository: Repository;
  complexity: Record<string, number> | null;
  functionLength: Record<string, number>;
  duplication: Finding[] | null;
}

export interface UnitCacheRead {
  cache: UnitCache;
  problem: string | null;
}

export interface ReportedFindings {
  name: string;
  version: string;
  commit: string;
  modified: boolean;
  reportedAt: string;
  findings: unknown;
  inputs: Record<string, string>;
}

export type SettleEnding = "complete" | "checkpoint";

export type CompletedRun =
  | { status: "stored" }
  | { status: "absent" }
  | { status: "invalid"; reason: string };

export interface CommitResults {
  commit: string;
  stored: StoredFindings[];
  overlays: StoredOverlay[];
}

export interface FindingsRepository {
  findingsPath(root: string, sensor: string, scope?: RunScope): string;
  readDocument(root: string, sensor: string): SensorFindings;
  measuredOf(root: string, sensor: string): Measured | null;
  discardAnalysis(root: string, off: boolean): void;
  readAll(root: string): StoredFindings[];
  readOverlays(root: string): StoredOverlay[];
  readStructure(root: string): SensorFindings | null;
  modifiedMs(root: string, sensor: string): number | null;
  save(root: string, document: SensorFindings): void;
  remove(root: string, sensor: string): void;
  readUnitCache(root: string): UnitCacheRead;
  writeUnitCache(root: string, cache: UnitCache): string | null;
  saveStructureOverlay(root: string, input: StructureOverlayInput): void;
  documentOfReport(report: ReportedFindings): SensorFindings;
  documentOfAccumulated(
    document: AccumulatedDocument,
    expected: { name: string; commit: string },
  ): SensorFindings;
  stage(
    root: string,
    scope: RunScope,
    document: SensorFindings,
    overlay: AccumulatedOverlay | null,
  ): void;
  settle(
    root: string,
    scope: RunScope,
    name: string,
    ending: SettleEnding,
  ): "replaced" | "kept";
  promote(
    root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): "promoted" | "discarded" | "absent";
  conclude(
    root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): CompletedRun;
  readCommits(root: string): CommitResults[];
  removeCommit(root: string, commit: string): void;
}
