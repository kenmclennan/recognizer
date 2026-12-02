import type { RecordedScanRepository } from "../../domain/history/recorded-scan-repository.js";
import type { Limiter } from "../shared/limiter.js";
import type { Git } from "../shared/ports/git.js";
import type { RepositoryFiles } from "../shared/ports/repository-files.js";
import type { WorkTree } from "./ports/work-tree.js";

export interface ScanBaselinePorts {
  readonly git: Git;
  readonly files: RepositoryFiles;
  readonly recordedScans: RecordedScanRepository;
  readonly workTree: WorkTree;
  readonly limiter: Limiter;
}
