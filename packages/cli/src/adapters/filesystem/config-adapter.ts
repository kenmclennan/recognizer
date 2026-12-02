import type {
  ConfigDocument,
  ConfigRepository,
  RepositoryText,
  StructureSettings,
  SuiteEntry,
} from "@recognizer/core";
import { parse } from "yaml";
import type { Io } from "../../cli.js";
import {
  type Config,
  type ConfigRead,
  ConfigReads,
  parseConfig,
  SensorSettings,
} from "../../config-parse.js";
import { InputError } from "../../errors.js";
import { resolveStructureSettings } from "../../structure-sensor.js";
import { configFile, readConfig } from "./config-files.js";
import { readRepositoryText, saveRepositoryText } from "./repository-text.js";

export class ConfigAdapter implements ConfigRepository {
  constructor(
    private readonly io: Io,
    private readonly read: ConfigRead,
  ) {}

  scannerSetup(root: string): {
    scanners: Record<string, string>;
  } {
    const registered = readConfig(this.io, root, ["scanners"]);

    return {
      scanners: registered?.scanners ?? {},
    };
  }

  run(root: string, skipRetired: boolean): ConfigDocument | null {
    return (ConfigReads.of(this.read).readsAnyConfig()
      ? readConfig(this.io, root, this.read, { skipRetired })
      : null) as unknown as ConfigDocument | null;
  }

  analysis(root: string, skipRetired: boolean): ConfigDocument | null {
    return readConfig(this.io, root, ["sensors"], {
      skipRetired,
    }) as unknown as ConfigDocument | null;
  }

  readsSensorConfig(): boolean {
    return ConfigReads.of(this.read).readsSensors();
  }

  structureSettings(root: string): StructureSettings | "off" {
    return resolveStructureSettings(readConfig(this.io, root, ["sensors"]));
  }

  sensorSettings(
    config: ConfigDocument | null,
    name: string,
  ): Record<string, unknown> {
    return SensorSettings.of(
      config as unknown as Config | null,
      name,
      JSON,
    ).values();
  }

  tests(config: ConfigDocument | null): SuiteEntry[] | undefined {
    return (config as unknown as Config | null)?.tests;
  }

  sensorConfig(root: string): ConfigDocument | null {
    return readConfig(this.io, root, [
      "sensors",
      "tests",
    ]) as unknown as ConfigDocument | null;
  }

  text(root: string): RepositoryText {
    return readRepositoryText(this.io, configFile(root));
  }

  saveText(root: string, text: string): void {
    saveRepositoryText(this.io, configFile(root), text);
  }

  invalidReasons(root: string): string[] | null {
    try {
      const text = this.text(root);

      if (text.present) {
        parseConfig(text.text);
      }

      return null;
    } catch (error) {
      return error instanceof InputError
        ? error.messages
        : [(error as Error).message];
    }
  }

  setupDocument(root: string): {
    present: boolean;
    document: Record<string, unknown>;
  } {
    const file = configFile(root);

    if (!this.io.exists(file)) {
      return { present: false, document: {} };
    }

    try {
      const value: unknown = parse(this.io.readFile(file));

      return {
        present: true,
        document:
          typeof value === "object" && value !== null && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {},
      };
    } catch {
      return { present: true, document: {} };
    }
  }
}
