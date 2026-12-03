import type { StoredAppSettings } from "./stored-app-settings.value-object.js";

export interface AppSettingsRepository {
  load(): StoredAppSettings;
  store(settings: StoredAppSettings): void;
}
