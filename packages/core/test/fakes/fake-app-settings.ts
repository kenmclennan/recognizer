import { type AppSettingsRepository, InvalidRequest } from "../../src/index.js";

export class FakeAppSettings implements AppSettingsRepository {
  object: Record<string, unknown> | null = null;
  failLoad: string | null = null;
  stores = 0;

  static holding(object: Record<string, unknown>): FakeAppSettings {
    const fake = new FakeAppSettings();

    fake.object = object;

    return fake;
  }

  load(): Record<string, unknown> | null {
    if (this.failLoad !== null) {
      throw new InvalidRequest([this.failLoad]);
    }

    return this.object === null ? null : structuredClone(this.object);
  }

  store(object: Record<string, unknown>): void {
    this.object = structuredClone(object);
    this.stores += 1;
  }
}
