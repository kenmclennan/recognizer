import type { Finding } from "../analysis/finding.entity.js";
import type { Repository } from "../repository.js";
import type { PluginName } from "../shared/plugin-name.value-object.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { SensorFindings } from "./sensor-findings.value-object.js";

export type GatheredFindings =
  | {
      name: string;
      status: "read";
      document: SensorFindings;
      hidden: Finding[];
      valid: boolean;
      reported?: true;
    }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "unregistered" };

export interface SensorFindingsFiles {
  gather(
    say: Say,
    root: RepositoryRoot,
    repository: Repository,
    allowed: string[],
  ): readonly GatheredFindings[];
  violationKeys(sensor: PluginName | null, record: Finding): readonly string[];
  testsHash(root: RepositoryRoot, repository: Repository): string | null;
}
