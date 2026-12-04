import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { DescriptionLines } from "../../../domain/run/description-lines.value-object.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadDescriptionLines } from "./read-description-lines.port.js";

export class ReadDescriptionLinesUseCase implements ReadDescriptionLines {
  constructor(
    private readonly ports: {
      structure: Pick<StructureRepository, "read">;
      describer: Pick<Describer, "locate">;
      responsibilities: Pick<ResponsibilitiesRepository, "readWithTime">;
      config: Pick<ConfigRepository, "invalidReasons">;
    },
  ) {}

  read(root: RepositoryRoot): DescriptionLines {
    try {
      if (this.ports.config.invalidReasons(root) !== null) {
        return { kind: "unread" };
      }

      const describer = this.ports.describer.locate(root).describer;

      if (describer === null) {
        return { kind: "unread" };
      }

      const stamped = this.ports.responsibilities.readWithTime(root);
      const structure = this.ports.structure.read(root);
      const standing = stamped.responsibilities.standing(
        structure.files.map(({ path }) => path),
        structure.scannedHashes(),
        describer,
      );

      return { kind: "read", at: stamped.modifiedAtMs, ...standing };
    } catch (error) {
      if (!InvalidRequest.is(error)) {
        throw error;
      }

      return { kind: "unread" };
    }
  }
}
