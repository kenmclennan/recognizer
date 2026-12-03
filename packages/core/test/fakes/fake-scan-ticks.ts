import {
  InvalidRequest,
  type ScanTicksRepository,
  type StoredTicks,
} from "../../src/index.js";

export class FakeScanTicks implements ScanTicksRepository {
  value: unknown = null;
  text: string | null = null;
  unreadable = false;
  stores = 0;

  static holding(value: unknown): FakeScanTicks {
    const fake = new FakeScanTicks();

    fake.value = value;

    return fake;
  }

  place(text: string): void {
    this.text = text;

    try {
      this.value = JSON.parse(text);
      this.unreadable = false;
    } catch {
      this.value = null;
      this.unreadable = true;
    }
  }

  load(): unknown {
    if (this.unreadable) {
      throw new InvalidRequest(["the stored file is not valid JSON"]);
    }

    return structuredClone(this.value);
  }

  store(value: Record<string, StoredTicks>): void {
    this.value = structuredClone(value);
    this.text = null;
    this.unreadable = false;
    this.stores += 1;
  }
}
