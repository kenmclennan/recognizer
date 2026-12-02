import type { RecordedScanRepository } from "../../domain/history/recorded-scan-repository.js";
import type { Git } from "../../domain/shared/git.port.js";
import type { RepositoryFiles } from "../../domain/shared/repository-files.port.js";
import type { LimiterService } from "../services/limiter.service.js";
import type { WorkTree } from "./ports/work-tree.js";

export interface ScanBaselinePorts {
  readonly git: Git;
  readonly files: RepositoryFiles;
  readonly recordedScans: RecordedScanRepository;
  readonly workTree: WorkTree;
  readonly limiter: LimiterService;
}
