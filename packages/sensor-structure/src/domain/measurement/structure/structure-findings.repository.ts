import type {
  Finding,
  Repository,
  RepositoryRoot,
  SensorFindings,
} from "@recognizer/core";

export interface StructureOverlayInput {
  readonly commit: string;
  readonly modified: boolean;
  readonly repository: Repository;
  readonly complexity: Readonly<Record<string, number>> | null;
  readonly functionLength: Readonly<Record<string, number>>;
  readonly duplication: readonly Finding[] | null;
}

export interface StructureFindingsRepository {
  readStructure(root: RepositoryRoot): SensorFindings | null;
  save(root: RepositoryRoot, document: SensorFindings): void;
  saveStructureOverlay(
    root: RepositoryRoot,
    input: StructureOverlayInput,
  ): void;
}
