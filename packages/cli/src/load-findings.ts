import type { Repository, SensorResults } from "@recognizer/core";
import { FindingsAdapter } from "./adapters/filesystem/findings-adapter.js";
import { SensorCatalogAdapter } from "./adapters/plugins/sensor-catalog-adapter.js";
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
      digest: new DigestAdapter(),
      testHashes: new CompositionRoot().testHashes(io, installedLanguages(io)),
    })
    .read(
      (stream, text) =>
        stream === "stdout" ? io.stdout(text) : io.stderr(text),
      root,
      repository,
    );
}
