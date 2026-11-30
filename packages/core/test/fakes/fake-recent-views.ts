import type { RecentViewsRepository } from "../../src/index.js";

export class FakeRecentViews implements RecentViewsRepository {
  value: unknown = null;
  text: string | null = null;
  stores = 0;

  static holding(value: unknown): FakeRecentViews {
    const fake = new FakeRecentViews();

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

  store(value: Record<string, string[]>): void {
    this.value = structuredClone(value);
    this.text = null;
    this.stores += 1;
  }
}
