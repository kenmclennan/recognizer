import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type TestReportsRead =
  | { readonly kind: "reported"; readonly entries: Map<string, string> }
  | { readonly kind: "failed"; readonly reason: string };

export interface TestReports {
  entries(root: RepositoryRoot): TestReportsRead;
}
