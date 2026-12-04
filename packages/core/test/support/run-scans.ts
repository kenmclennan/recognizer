import {
  type ChooseCheckLanguages,
  type ChooseCheckLanguagesPorts,
  ChooseCheckLanguagesUseCase,
  type RunLog,
  type RunPhases,
  type RunPorts,
  RunRecorderService,
  type RunRecorders,
  type RunScan,
  RunScanUseCase,
  type ScanRoots,
  type ScanSink,
} from "../../src/index.js";

export class CoreRunScans implements ScanRoots, RunRecorders {
  runScan(ports: RunPorts, phases: RunPhases): RunScan {
    return new RunScanUseCase(ports, phases, this);
  }

  checkLanguages(ports: ChooseCheckLanguagesPorts): ChooseCheckLanguages {
    return new ChooseCheckLanguagesUseCase(ports);
  }

  recorder(sink: ScanSink, runLog: RunLog | null): RunRecorderService {
    return new RunRecorderService(sink, runLog);
  }
}
