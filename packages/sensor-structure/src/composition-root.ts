import {
  DigestAdapter,
  installedScannerPlugins,
  nodeIo,
  PublishedLanguagesAdapter,
  SourceFilesAdapter,
} from "recognizer/sensor-library";
import { GrammarRulesAdapter } from "./adapters/grammar-rules-adapter.js";
import { NoUnitCacheAdapter } from "./adapters/no-unit-cache-adapter.js";
import { ParsingAdapter } from "./adapters/parsing-adapter.js";
import { DuplicationMeasuringService } from "./application/measurement/services/duplication-measuring.service.js";
import {
  type StructureMeasuringPorts,
  StructureMeasuringService,
} from "./application/measurement/services/structure-measuring.service.js";
import { StructureSensor } from "./measure.js";

export class CompositionRoot {
  structureSensor(): StructureSensor {
    const languages = new PublishedLanguagesAdapter(installedScannerPlugins);
    const ports: StructureMeasuringPorts = {
      findings: new NoUnitCacheAdapter(),
      source: new SourceFilesAdapter(nodeIo()),
      digest: new DigestAdapter(),
      languages,
    };

    return new StructureSensor({
      grammarRules: new GrammarRulesAdapter(installedScannerPlugins),
      parsing: new ParsingAdapter(),
      languages,
      measuring: new StructureMeasuringService(
        ports,
        new DuplicationMeasuringService(ports),
      ),
    });
  }
}
