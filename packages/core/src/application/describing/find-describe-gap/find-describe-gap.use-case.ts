import { DescribeGap } from "../../../domain/describing/describe-gap.value-object.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { LineKind } from "../../../domain/run/scan-plan.value-object.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { FindDescribeGap } from "./find-describe-gap.port.js";

export class FindDescribeGapUseCase implements FindDescribeGap {
  constructor(
    private readonly ports: {
      structure: Pick<StructureRepository, "read">;
      describer: Pick<Describer, "locate">;
      responsibilities: Pick<ResponsibilitiesRepository, "read">;
    },
  ) {}

  find(
    root: RepositoryRoot,
    modules: readonly string[],
  ): readonly string[] | null {
    try {
      const describer = this.ports.describer.locate(root).describer;

      if (describer === null) {
        return null;
      }

      const lines = this.ports.responsibilities.read(root);
      const hashes = this.ports.structure.read(root).scannedHashes();

      return DescribeGap.of(
        (id): LineKind => describer.kindOf(lines.get(id), hashes.get(id)),
        modules,
      ).stale;
    } catch (error) {
      if (!InvalidRequest.is(error)) {
        throw error;
      }

      return DescribeGap.of((): LineKind => "unknown", modules).stale;
    }
  }
}
