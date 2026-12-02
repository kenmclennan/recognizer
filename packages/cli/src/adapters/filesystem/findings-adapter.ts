import { join } from "node:path";
import {
  type AccumulatedDocument,
  type AccumulatedOverlay,
  type CommitResults,
  type CompletedRun,
  type FindingsRepository,
  type Measured,
  type ReportedFindings,
  RepositoryRoot,
  type RunScope,
  type SensorFindings,
  type SettleEnding,
  type StoredFindings,
  type StoredOverlay,
  type StructureOverlayInput,
  type UnitCache,
  type UnitCacheRead,
  unitCacheDocument,
  unitCacheOf,
} from "@recognizer/core";
import { type Io, packageVersion } from "../../cli.js";
import { type Overlay, validateOverlay } from "../../overlays.js";
import {
  buildStructureOverlay,
  STRUCTURE_OVERLAY_METRICS,
} from "../../structure-overlay.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import {
  concludePair,
  findingsFile,
  findingsFolder,
  overlayFile,
  promotePair,
  readCommits,
  readStoredFindings,
  readStoredOverlays,
  removeCommit,
  settlePair,
  stagePair,
  writeFindings,
} from "./findings-files.js";
import {
  readSensorFindings,
  sensorFindingsOfReport,
} from "./findings-translator.js";

export function unitCachePath(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "cache", "duplication-units.json");
}

function structureOverlayFile(root: string): string {
  return join(
    root,
    RepositoryRoot.FOLDER,
    "cache",
    "overlays",
    "structure.json",
  );
}

export class FindingsAdapter implements FindingsRepository {
  constructor(private readonly io: Io) {}

  findingsPath(root: string, sensor: string, scope?: RunScope): string {
    return findingsFile(root, sensor, scope ?? { kind: "working-tree" });
  }

  readDocument(root: string, sensor: string): SensorFindings {
    return readSensorFindings(
      JSON.parse(this.io.readFile(findingsFile(root, sensor))),
      { name: sensor },
    );
  }

  measuredOf(root: string, sensor: string): Measured | null {
    const file = findingsFile(root, sensor);

    if (!this.io.exists(file)) {
      return null;
    }

    try {
      const document = readSensorFindings(JSON.parse(this.io.readFile(file)), {
        name: sensor,
      });

      return {
        ...(document.inputs !== undefined ? { inputs: document.inputs } : {}),
        ...(document.tests !== undefined ? { tests: document.tests } : {}),
      };
    } catch {
      return {};
    }
  }

  discardAnalysis(root: string, off: boolean): void {
    this.io.remove(findingsFile(root, "duplication"));

    if (off) {
      this.io.remove(findingsFile(root, "structure"));
      this.io.remove(structureOverlayFile(root));
    }
  }

  readAll(root: string): StoredFindings[] {
    return readStoredFindings(this.io, root);
  }

  readOverlays(root: string): StoredOverlay[] {
    return readStoredOverlays(this.io, root);
  }

  readStructure(root: string): SensorFindings | null {
    try {
      return readSensorFindings(
        JSON.parse(this.io.readFile(findingsFile(root, "structure"))),
        { name: "structure" },
      );
    } catch {
      return null;
    }
  }

  modifiedMs(root: string, sensor: string): number | null {
    const modified = this.io.modified?.(findingsFile(root, sensor));

    return modified === undefined || modified === null
      ? null
      : Math.floor(modified);
  }

  save(root: string, document: SensorFindings): void {
    writeFindings(this.io, root, document);
  }

  remove(root: string, sensor: string): void {
    this.io.remove(findingsFile(root, sensor));
    this.io.remove(overlayFile(root, sensor));
  }

  readUnitCache(root: string): UnitCacheRead {
    const path = unitCachePath(root);

    if (!this.io.exists(path)) {
      return { cache: {}, problem: null };
    }

    try {
      return {
        cache: unitCacheOf(JSON.parse(this.io.readFile(path))),
        problem: null,
      };
    } catch (error) {
      return {
        cache: {},
        problem: `duplication: ignored the unreadable unit cache ${path}: ${(error as Error).message}\n`,
      };
    }
  }

  writeUnitCache(root: string, cache: UnitCache): string | null {
    const target = unitCachePath(root);
    const temp = `${target}.tmp`;

    ensureCacheIgnore(this.io, temp);

    try {
      this.io.writeFile(temp, `${JSON.stringify(unitCacheDocument(cache))}\n`);
      this.io.rename(temp, target);

      return null;
    } catch (error) {
      this.io.remove(temp);

      return `duplication: could not write the unit cache: ${(error as Error).message}\n`;
    }
  }

  saveStructureOverlay(root: string, input: StructureOverlayInput): void {
    this.writeStructureOverlay(
      root,
      buildStructureOverlay({ ...input, version: packageVersion() }),
    );
  }

  private writeStructureOverlay(root: string, overlay: Overlay): void {
    validateOverlay(overlay, {
      commit: overlay.commit,
      modified: overlay.modified,
      metrics: STRUCTURE_OVERLAY_METRICS,
    });

    const target = structureOverlayFile(root);
    const temp = `${target}.tmp`;

    ensureCacheIgnore(this.io, temp);

    try {
      this.io.writeFile(temp, `${JSON.stringify(overlay, null, 2)}\n`);
      this.io.rename(temp, target);
    } catch (error) {
      this.io.remove(temp);

      throw error;
    }
  }

  documentOfAccumulated(
    document: AccumulatedDocument,
    expected: { name: string; commit: string },
  ): SensorFindings {
    return readSensorFindings(document, expected);
  }

  documentOfReport(report: ReportedFindings): SensorFindings {
    return sensorFindingsOfReport(report);
  }

  stage(
    root: string,
    scope: RunScope,
    document: SensorFindings,
    overlay: AccumulatedOverlay | null,
  ): void {
    stagePair(this.io, root, scope, document, overlay);
  }

  settle(
    root: string,
    scope: RunScope,
    name: string,
    ending: SettleEnding,
  ): "replaced" | "kept" {
    return settlePair(this.io, root, scope, name, ending);
  }

  promote(
    root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): "promoted" | "discarded" | "absent" {
    return promotePair(this.io, root, scope, name, commit);
  }

  conclude(
    root: string,
    scope: RunScope,
    name: string,
    commit: string,
  ): CompletedRun {
    return concludePair(this.io, root, scope, name, commit);
  }

  readCommits(root: string): CommitResults[] {
    return readCommits(this.io, root);
  }

  removeCommit(root: string, commit: string): void {
    removeCommit(this.io, root, commit);
  }
}
