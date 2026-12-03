import type { PolicyRule } from "../analysis/policy-rule.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { PolicyFile } from "./policy-file.entity.js";
import type { PolicyPath } from "./policy-path.value-object.js";

export interface PolicyRepository {
  present(root: RepositoryRoot): boolean;
  rules(root: RepositoryRoot): readonly PolicyRule[] | null;
  rulesAt(file: PolicyPath): readonly PolicyRule[];
  defaultFile(root: RepositoryRoot): PolicyPath | null;
  document(root: RepositoryRoot): Record<string, unknown>;
  load(root: RepositoryRoot): PolicyFile;
  save(file: PolicyFile): void;
  problems(file: PolicyFile): string[];
  parseDocument(document: Record<string, unknown>): readonly PolicyRule[];
}
