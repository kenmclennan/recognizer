import type { ScanTicksRepository, StoredTicks } from "../../src/index.js";

export class FakeScanTicks implements ScanTicksRepository {
  value: unknown = null;
  text: string | null = null;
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
    } catch {
      this.value = null;
    }
  }

  load(): unknown {
    return structuredClone(this.value);
  }

  store(value: Record<string, StoredTicks>): void {
    this.value = structuredClone(value);
    this.text = null;
    this.stores += 1;
  }
}
