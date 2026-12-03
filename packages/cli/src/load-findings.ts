import type { Repository, SensorResults } from "@recognizer/core";
import { FindingsAdapter } from "./adapters/filesystem/findings-adapter.js";
import { RepositoryFilesAdapter } from "./adapters/filesystem/repository-files-adapter.js";
import { SourceFilesAdapter } from "./adapters/filesystem/source-files-adapter.js";
import { SensorCatalogAdapter } from "./adapters/plugins/sensor-catalog-adapter.js";
import { TestReportsAdapter } from "./adapters/plugins/test-reports-adapter.js";
import { DigestAdapter } from "./adapters/system/digest-adapter.js";
import type { Io } from "./cli.js";
import { CompositionRoot } from "./composition-root.js";
import { installedLanguages } from "./published-languages.js";

export function loadFindings(
  io: Io,
  root: string,
  repository: Repository,
): SensorResults {
  return new CompositionRoot()
    .sensorResults(new SensorCatalogAdapter(io), {
      findings: new FindingsAdapter(io),
      source: new SourceFilesAdapter(io),
      repositoryFiles: new RepositoryFilesAdapter(io),
      digest: new DigestAdapter(),
      testReports: new TestReportsAdapter(io),
      languages: installedLanguages(io),
    })
    .read(
      (stream, text) =>
        stream === "stdout" ? io.stdout(text) : io.stderr(text),
      root,
      repository,
    );
}
