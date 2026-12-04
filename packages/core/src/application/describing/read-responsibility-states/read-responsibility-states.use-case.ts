import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import type { ResponsibilityStateView } from "../../../domain/describing/responsibilities.entity.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ReadResponsibilityStates,
  ResponsibilityStatesView,
} from "./read-responsibility-states.port.js";

export class ReadResponsibilityStatesUseCase
  implements ReadResponsibilityStates
{
  constructor(
    private readonly ports: {
      structure: Pick<StructureRepository, "read">;
      describer: Pick<Describer, "locate">;
      responsibilities: Pick<ResponsibilitiesRepository, "readWithTime">;
      config: Pick<ConfigRepository, "invalidReasons">;
    },
  ) {}

  read(request: {
    root: RepositoryRoot;
    modules: string[];
  }): ResponsibilityStatesView {
    const { root, modules } = request;
    const states: Record<string, ResponsibilityStateView> = {};
    let describedAtMs: number | null = null;

    try {
      const stamped = this.ports.responsibilities.readWithTime(root);

      describedAtMs = stamped.modifiedAtMs;
      this.requireValidConfig(root);

      const describer = this.ports.describer.locate(root).describer;
      const hashes = this.ports.structure.read(root).scannedHashes();

      for (const id of modules) {
        states[id] = stamped.responsibilities.stateOf(
          id,
          hashes.get(id),
          describer,
        );
      }
    } catch (error) {
      if (!InvalidRequest.is(error)) {
        throw error;
      }

      const reason = error.messages.join("; ");

      for (const id of modules) {
        states[id] = { kind: "unknown", reason };
      }
    }

    return { states, describedAtMs };
  }

  private requireValidConfig(root: RepositoryRoot): void {
    const reasons = this.ports.config.invalidReasons(root);

    if (reasons !== null) {
      throw new InvalidRequest([`config.yaml: ${reasons.join("; ")}`]);
    }
  }
}
