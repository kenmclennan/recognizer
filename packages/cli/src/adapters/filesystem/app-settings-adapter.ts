import { join } from "node:path";
import {
  type AppSettingsRepository,
  InvalidRequest,
  StoredAppSettings,
} from "@recognizer/core";
import { appConfigDir } from "../../app-settings.js";
import type { Io } from "../../cli.js";
import { saveRepositoryText } from "./save-repository-text.js";

export class AppSettingsAdapter implements AppSettingsRepository {
  constructor(private readonly io: Io) {}

  load(): StoredAppSettings {
    const file = this.file();

    if (!this.io.exists(file)) {
      return StoredAppSettings.of(null);
    }

    let value: unknown;

    try {
      value = JSON.parse(this.io.readFile(file));
    } catch (error) {
      throw new InvalidRequest([
        `config.json is not valid JSON: ${(error as Error).message}`,
      ]);
    }

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new InvalidRequest(["config.json must be a JSON object"]);
    }

    return StoredAppSettings.of(value as Record<string, unknown>);
  }

  store(settings: StoredAppSettings): void {
    saveRepositoryText(
      this.io,
      this.file(),
      `${JSON.stringify(settings.json() ?? {}, null, 2)}\n`,
    );
  }

  private file(): string {
    return join(appConfigDir(this.io), "config.json");
  }
}
