import {
  type AppSettingsRepository,
  InvalidRequest,
  StoredAppSettings,
} from "../../src/index.js";

export class FakeAppSettings implements AppSettingsRepository {
  object: Record<string, unknown> | null = null;
  failLoad: string | null = null;
  stores = 0;

  static holding(object: Record<string, unknown>): FakeAppSettings {
    const fake = new FakeAppSettings();

    fake.object = object;

    return fake;
  }

  load(): StoredAppSettings {
    if (this.failLoad !== null) {
      throw new InvalidRequest([this.failLoad]);
    }

    return StoredAppSettings.of(
      this.object === null ? null : structuredClone(this.object),
    );
  }

  store(settings: StoredAppSettings): void {
    this.object = settings.json() ?? {};
    this.stores += 1;
  }
}
