import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface TestReports {
  entries(root: RepositoryRoot): Map<string, string> | null;
}
