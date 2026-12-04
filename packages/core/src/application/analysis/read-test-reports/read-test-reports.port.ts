import type { TestReportsRead } from "../../../domain/analysis/test-reports.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadTestReports {
  entries(root: RepositoryRoot): TestReportsRead;
}
