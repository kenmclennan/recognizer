import type { RepositoryRoot, SensorFindings } from "@recognizer/core";
import type { FakeFindingsRepository } from "../../../core/test/fakes/fake-findings-repository.js";
import type {
  StructureFindingsRepository,
  StructureOverlayInput,
} from "../../src/domain/measurement/structure/structure-findings.repository.js";

export class FakeStructureFindings implements StructureFindingsRepository {
  readonly overlays: StructureOverlayInput[] = [];

  constructor(private readonly findings: FakeFindingsRepository) {}

  readStructure(): SensorFindings | null {
    const stored = this.findings
      .readAll()
      .find(({ name }) => name === "structure");

    return stored?.status === "read" ? stored.document : null;
  }

  save(root: RepositoryRoot, document: SensorFindings): void {
    this.findings.save(root, document);
  }

  saveStructureOverlay(
    _root: RepositoryRoot,
    input: StructureOverlayInput,
  ): void {
    this.overlays.push(input);
  }
}
