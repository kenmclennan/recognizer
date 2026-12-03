import type { ScanTicksRepository, StoredTicks } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";
import { ticksDomainOf } from "./scan-ticks-translator.js";

export class ScanTicksAdapter implements ScanTicksRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "scan-ticks.json");
  }

  load(): unknown {
    return ticksDomainOf(this.file.load());
  }

  store(value: Record<string, StoredTicks>): void {
    this.file.store(value);
  }
}
