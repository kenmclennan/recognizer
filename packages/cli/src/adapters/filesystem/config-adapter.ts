import {
  ConfigDocument,
  ConfigFile,
  type ConfigRepository,
  type PublishedLimits,
  type RegisteredScanners,
  type RepositoryRoot,
  type SetupDocument,
} from "@recognizer/core";
import { parse } from "yaml";
import type { Io } from "../../cli.js";
import {
  type ConfigRead,
  ConfigReads,
  parseConfig,
} from "../../config-parse.js";
import { InputError } from "../../errors.js";
import { PublishedLimitRules } from "../../published-limit-rules.js";
import { resolveStructureSettings } from "../../structure-sensor.js";
import { configFile, readConfig } from "./config-files.js";
import { readRepositoryText, saveRepositoryText } from "./repository-text.js";

export class ConfigAdapter implements ConfigRepository {
  constructor(
    private readonly io: Io,
    private readonly read: ConfigRead,
  ) {}

  scannerSetup(root: RepositoryRoot): RegisteredScanners {
    const registered = readConfig(this.io, root.value, ["scanners"]);

    return {
      scanners: { ...(registered?.scanners() ?? {}) },
    };
  }

  run(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null {
    return ConfigReads.of(this.read).readsAnyConfig()
      ? this.document(
          readConfig(this.io, root.value, this.read, { skipRetired }),
        )
      : null;
  }

  analysis(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null {
    return this.document(
      readConfig(this.io, root.value, ["sensors"], { skipRetired }),
    );
  }

  readsSensorConfig(): boolean {
    return ConfigReads.of(this.read).readsSensors();
  }

  publishedLimits(root: RepositoryRoot): PublishedLimits {
    return PublishedLimitRules.of(
      resolveStructureSettings(readConfig(this.io, root.value, ["sensors"])),
    ).limits();
  }

  sensorConfig(root: RepositoryRoot): ConfigDocument | null {
    return this.document(readConfig(this.io, root.value, ["sensors", "tests"]));
  }

  load(root: RepositoryRoot): ConfigFile {
    return ConfigFile.stored(
      root,
      readRepositoryText(this.io, configFile(root.value)),
    );
  }

  save(file: ConfigFile): void {
    saveRepositoryText(this.io, configFile(file.root.value), file.text);
  }

  invalidReasons(root: RepositoryRoot): string[] | null {
    try {
      const file = this.load(root);

      if (file.present) {
        parseConfig(file.text);
      }

      return null;
    } catch (error) {
      return error instanceof InputError
        ? error.messages
        : [(error as Error).message];
    }
  }

  setupDocument(root: RepositoryRoot): SetupDocument {
    const file = configFile(root.value);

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

  private document(
    values: ReturnType<typeof readConfig>,
  ): ConfigDocument | null {
    return values === null ? null : ConfigDocument.of(values, JSON);
  }
}
