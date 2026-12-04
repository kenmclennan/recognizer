import { createHash } from "node:crypto";
import {
  Config,
  ConfigDocument,
  ConfigFile,
  type ConfigRepository,
  DEFAULT_STRUCTURE_SETTINGS,
  type RepositoryRoot,
  type StructureSettings,
  type TestSuite,
} from "../../src/index.js";
import type { FakeSensors } from "./fake-sensors.js";

export class FakeConfigRepository implements ConfigRepository {
  present = true;
  settings: StructureSettings | "off" = DEFAULT_STRUCTURE_SETTINGS;
  sensorSettingsByName: Record<string, Record<string, unknown>> = {};
  failSensorConfig: string | null = null;
  failSettings = false;
  scanners: Record<string, string> = {};
  failScannerSetup = false;

  constructor(private readonly invented: FakeSensors) {}

  scannerSetup(): { scanners: Record<string, string> } {
    if (this.failScannerSetup) {
      throw new Error("the config cannot be parsed");
    }

    return { scanners: this.scanners };
  }

  run(): ConfigDocument | null {
    return this.document();
  }

  analysis(): ConfigDocument | null {
    return this.document();
  }

  sensorConfig(): ConfigDocument | null {
    if (this.failSensorConfig !== null) {
      throw new Error(this.failSensorConfig);
    }

    return this.document();
  }

  held: string | null = null;
  saves: string[] = [];
  failText = false;

  load(root: RepositoryRoot): ConfigFile {
    if (this.failText) {
      throw new Error("the config cannot be read");
    }

    const text = this.held ?? "";

    return ConfigFile.stored(root, {
      present: this.held !== null,
      text,
      hash: createHash("sha256").update(text, "utf8").digest("hex"),
    });
  }

  save(file: ConfigFile): void {
    this.held = file.text;
    this.saves.push(file.text);
  }

  invalid: string[] | null = null;

  invalidReasons(): string[] | null {
    return this.invalid;
  }

  setup: Record<string, unknown> = {};

  setupDocument(): { present: boolean; document: Record<string, unknown> } {
    return { present: this.present, document: this.setup };
  }

  private document(): ConfigDocument | null {
    if (!this.present) {
      return null;
    }

    const suites: TestSuite[] = this.invented.suites.map((name) => ({
      name,
      language: "python",
      directory: ".",
      command: "",
    }));

    return ConfigDocument.of(
      Config.of({
        sensors: this.sensorSettingsByName,
        ...(suites.length === 0 ? {} : { tests: suites }),
      }),
      JSON,
    );
  }

  readsSensorConfig(): boolean {
    return false;
  }

  structureSettings(): StructureSettings | "off" {
    if (this.failSettings) {
      throw new Error("the config cannot be parsed");
    }

    return this.settings;
  }
}
