import {
  RememberedScanTicks,
  type ScanTicksRepository,
} from "../../src/index.js";
import { HeldJson } from "./held-json.js";

export class FakeScanTicks extends HeldJson implements ScanTicksRepository {
  static holding(value: unknown): FakeScanTicks {
    const fake = new FakeScanTicks();

    fake.value = value;

    return fake;
  }

  load(): RememberedScanTicks {
    return this.loadAs(
      (json) => RememberedScanTicks.fromJson(json),
      RememberedScanTicks.empty(),
    );
  }

  store(ticks: RememberedScanTicks): void {
    this.stored(ticks.json());
  }
}
