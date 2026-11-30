export interface AppSettingsRepository {
  load(): Record<string, unknown> | null;
  store(object: Record<string, unknown>): void;
}
