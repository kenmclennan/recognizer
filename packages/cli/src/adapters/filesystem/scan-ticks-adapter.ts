import {
  RememberedScanTicks,
  type ScanTicksRepository,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";
import { ticksDomainOf } from "./scan-ticks-translator.js";

export class ScanTicksAdapter implements ScanTicksRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "scan-ticks.json");
  }

  load(): RememberedScanTicks {
    return this.file.loadAs(
      (json) => RememberedScanTicks.fromJson(ticksDomainOf(json)),
      RememberedScanTicks.empty(),
    );
  }

  store(ticks: RememberedScanTicks): void {
    this.file.store(ticks.json());
  }
}
