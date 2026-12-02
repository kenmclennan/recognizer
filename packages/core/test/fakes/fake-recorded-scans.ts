import type { RecordedScan, RecordedScanRepository } from "../../src/index.js";

export class FakeRecordedScans implements RecordedScanRepository {
  scans: readonly RecordedScan[] = [];

  read(): readonly RecordedScan[] {
    return this.scans;
  }
}
