import type { ConfigDocument } from "../../../domain/configuration/config-document.entity.js";
import type { PolicyRule } from "../../../domain/policy-rule.js";
import type { Repository } from "../../../domain/repository.js";
import type { Say } from "../../../domain/shared/process.port.js";
import type { StructureSettings } from "../../../domain/structure-settings.js";

export interface Analysis {
  readonly name: string;
  analysisPlan(config: ConfigDocument | null): StructureSettings | "off";
  reportPolicyProblems(
    root: string,
    repository: Repository,
    rules: readonly PolicyRule[] | null,
    say: Say,
    file?: string,
  ): void;
}
