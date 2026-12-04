import {
  type DocumentFreshness,
  type Finding,
  type HealthDisc,
  type ModuleStanding,
  type PolicyRule,
  Repository,
  RepositoryWire,
  type SelectionStandings,
  SelectionTally,
  type SensorFindingsHeader,
  type TestsDigest,
} from "@recognizer/core";
import type { OverlayFileInput } from "./overlay-model";
import type { ScanReport } from "./scan-report";
import type { SensorStatus } from "./sensor-run";

export type LoadedScan = { file: string; repository: Repository };

export type Loaded = {
  modules: string[];
  scans: LoadedScan[];
  repository: Repository;
  policy: PolicyRule[] | null;
  baselineProblem?: string | null;
  notices: string[];
  findings: SensorFindingsHeader[];
  sensors: SensorStatus[];
  overlays?: OverlayFileInput[];
  overlaysUnreadable?: { name: string; reason: string }[];
  tests?: TestsDigest;
  freshness?: Record<string, DocumentFreshness>;
  split: Record<
    string,
    {
      shown: Finding[];
      hidden: Finding[];
      visible: Finding[];
    }
  >;
  standing: Record<string, ModuleStanding>;
  folders: Record<string, HealthDisc>;
  selections: SelectionStandings;
  measured: Record<string, string[]>;
  lastRun?: string | null;
};

export function loadScans(report: ScanReport): Loaded {
  const notices = [...report.notices];
  const scans: LoadedScan[] = [];
  const seen = new Set<string>();
  const modules: string[] = [];

  for (const { file, repository } of report.scans) {
    try {
      scans.push({
        file,
        repository: new RepositoryWire(repository).repository(),
      });
    } catch (error) {
      notices.push(`${file} is not a valid scan: ${(error as Error).message}`);
    }
  }

  for (const loaded of scans) {
    for (const file of loaded.repository.files) {
      if (!seen.has(file.path)) {
        seen.add(file.path);
        modules.push(file.path);
      }
    }
  }

  return {
    modules,
    scans,
    repository: Repository.join(scans.map((one) => one.repository)),
    policy: null,
    notices,
    findings: [],
    split: {},
    standing: {},
    folders: {},
    selections: new SelectionTally().standings(),
    measured: {},
    sensors: [],
  };
}
