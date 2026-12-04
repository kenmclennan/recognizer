import type {
  TestReports,
  TestReportsRead,
} from "../../../domain/analysis/test-reports.port.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadTestReports } from "./read-test-reports.port.js";

export class ReadTestReportsUseCase implements ReadTestReports {
  constructor(private readonly reports: TestReports) {}

  entries(root: RepositoryRoot): TestReportsRead {
    const reads = this.reports.installedReads();
    const { plugins } = new RegisteredPluginSet(reads.registered).discover(
      reads.reader(),
      this.reports.pluginFacts(),
      ["scanner"],
    );

    return this.reports.entries(
      root,
      plugins.filter((plugin) => plugin.manifest.reports_tests === true),
    );
  }
}
