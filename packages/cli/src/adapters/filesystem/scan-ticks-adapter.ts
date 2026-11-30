import type { ScanTicksRepository, StoredTicks } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { loadAppStateFile, storeAppStateFile } from "./app-state-file.js";

export class ScanTicksAdapter implements ScanTicksRepository {
  constructor(private readonly io: Io) {}

  load(): unknown {
    return loadAppStateFile(this.io, "scan-ticks.json");
  }

  store(value: Record<string, StoredTicks>): void {
    storeAppStateFile(this.io, "scan-ticks.json", value);
  }
}
