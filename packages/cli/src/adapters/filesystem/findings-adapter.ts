import { join } from "node:path";
import {
  type AccumulatedDocument,
  type AccumulatedOverlay,
  type CommitId,
  type CommitResults,
  type CompletedRun,
  type DocumentCommit,
  FindingsFile,
  type FindingsRepository,
  InvalidRequest,
  type Measured,
  PluginName,
  type ReportedFindings,
  RepositoryRoot,
  type RunScope,
  type SensorFindings,
  type SettleEnding,
  type StoredFindings,
  type StoredOverlay,
  type StructureOverlayInput,
  UnitCache,
  type UnitCacheRead,
  type UnitCacheWrite,
} from "@recognizer/core";
import { type Io, packageVersion } from "../../cli.js";
import { type Overlay, validateOverlay } from "../../overlays.js";
import {
  buildStructureOverlay,
  STRUCTURE_OVERLAY_METRICS,
} from "../../structure-overlay.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { FilesystemFailure } from "./filesystem-failure.js";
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

  findingsPath(
    root: RepositoryRoot,
    sensor: PluginName,
    scope?: RunScope,
  ): FindingsFile {
    return FindingsFile.of(
      findingsFile(root.value, sensor.value, scope ?? { kind: "working-tree" }),
    );
  }

  readDocument(root: RepositoryRoot, sensor: PluginName): SensorFindings {
    return readSensorFindings(
      JSON.parse(this.io.readFile(findingsFile(root.value, sensor.value))),
      { name: sensor.value },
    );
  }

  measuredOf(root: RepositoryRoot, sensor: PluginName): Measured | null {
    const file = findingsFile(root.value, sensor.value);

    if (!this.io.exists(file)) {
      return null;
    }

    let text: string;

    try {
      text = this.io.readFile(file);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }

    try {
      const document = readSensorFindings(JSON.parse(text), {
        name: sensor.value,
      });

      return {
        ...(document.inputs !== undefined ? { inputs: document.inputs } : {}),
        ...(document.tests !== undefined ? { tests: document.tests } : {}),
      };
    } catch (error) {
      throw this.unparsed(file, error);
    }
  }

  discardAnalysis(root: RepositoryRoot, off: boolean): void {
    this.io.remove(findingsFile(root.value, "duplication"));

    if (off) {
      this.io.remove(findingsFile(root.value, "structure"));
      this.io.remove(structureOverlayFile(root.value));
    }
  }

  readAll(root: RepositoryRoot): StoredFindings[] {
    return readStoredFindings(this.io, root.value);
  }

  readOverlays(root: RepositoryRoot): StoredOverlay[] {
    return readStoredOverlays(this.io, root.value);
  }

  builtInSensor(): PluginName {
    return PluginName.of("structure");
  }

  readStructure(root: RepositoryRoot): SensorFindings | null {
    const file = findingsFile(root.value, "structure");
    let text: string;

    try {
      text = this.io.readFile(file);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }

    try {
      return readSensorFindings(JSON.parse(text), { name: "structure" });
    } catch (error) {
      throw this.unparsed(file, error);
    }
  }

  modifiedMs(root: RepositoryRoot, sensor: PluginName): number | null {
    const modified = this.io.modified?.(findingsFile(root.value, sensor.value));

    return modified === undefined || modified === null
      ? null
      : Math.floor(modified);
  }

  save(root: RepositoryRoot, document: SensorFindings): void {
    writeFindings(this.io, root.value, document);
  }

  remove(root: RepositoryRoot, sensor: PluginName): void {
    this.io.remove(findingsFile(root.value, sensor.value));
    this.io.remove(overlayFile(root.value, sensor.value));
  }

  readUnitCache(root: RepositoryRoot): UnitCacheRead {
    const path = unitCachePath(root.value);

    if (!this.io.exists(path)) {
      return { cache: UnitCache.empty(), problem: null };
    }

    try {
      return {
        cache: UnitCache.read(JSON.parse(this.io.readFile(path))),
        problem: null,
      };
    } catch (error) {
      return {
        cache: UnitCache.empty(),
        problem: `duplication: ignored the unreadable unit cache ${path}: ${(error as Error).message}\n`,
      };
    }
  }

  writeUnitCache(root: RepositoryRoot, cache: UnitCache): UnitCacheWrite {
    const target = unitCachePath(root.value);
    const temp = `${target}.tmp`;

    ensureCacheIgnore(this.io, temp);

    try {
      this.io.writeFile(temp, `${JSON.stringify(cache.document())}\n`);
      this.io.rename(temp, target);

      return { problem: null };
    } catch (error) {
      this.io.remove(temp);

      return {
        problem: `duplication: could not write the unit cache: ${(error as Error).message}\n`,
      };
    }
  }

  saveStructureOverlay(
    root: RepositoryRoot,
    input: StructureOverlayInput,
  ): void {
    this.writeStructureOverlay(
      root.value,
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

  private unparsed(file: string, error: unknown): InvalidRequest {
    return new InvalidRequest([
      `${file} is not a findings document: ${(error as Error).message}; fix or remove it`,
    ]);
  }

  documentOfAccumulated(
    document: AccumulatedDocument,
    expected: { name: string; commit: string },
  ): SensorFindings {
    return readSensorFindings(document, expected);
  }

  documentOfReport(report: ReportedFindings): SensorFindings {
    return sensorFindingsOfReport({
      ...report,
      reportedAt: new Date(report.reportedAt).toISOString(),
    });
  }

  stage(
    root: RepositoryRoot,
    scope: RunScope,
    document: SensorFindings,
    overlay: AccumulatedOverlay | null,
  ): void {
    stagePair(this.io, root.value, scope, document, overlay);
  }

  settle(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    ending: SettleEnding,
  ): "replaced" | "kept" {
    return settlePair(this.io, root.value, scope, name.value, ending);
  }

  promote(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    commit: DocumentCommit,
  ): "promoted" | "discarded" | "absent" {
    return promotePair(this.io, root.value, scope, name.value, commit.value);
  }

  conclude(
    root: RepositoryRoot,
    scope: RunScope,
    name: PluginName,
    commit: DocumentCommit,
  ): CompletedRun {
    return concludePair(this.io, root.value, scope, name.value, commit.value);
  }

  readCommits(root: RepositoryRoot): CommitResults[] {
    return readCommits(this.io, root.value);
  }

  removeCommit(root: RepositoryRoot, commit: CommitId): void {
    removeCommit(this.io, root.value, commit.value);
  }
}
