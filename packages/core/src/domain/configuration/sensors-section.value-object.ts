import { DEFAULT_DUPLICATION_SETTINGS } from "../duplication-settings.js";
import { SensorConfigEntry } from "./sensor-config-entry.value-object.js";

export interface SettingFault {
  readonly path: string[];
  readonly message: string;
}

export interface MovedDuplication {
  readonly document: unknown;
  readonly messages: string[];
}

const DUPLICATION_KEYS: string[] = Object.keys(DEFAULT_DUPLICATION_SETTINGS);

export class SensorsSection {
  private constructor(private readonly document: unknown) {}

  static of(document: unknown): SensorsSection {
    return new SensorsSection(document);
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private copyOf(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.copyOf(item));
    }

    return this.isPlainObject(value)
      ? Object.fromEntries(
          Object.entries(value).map(([key, inner]) => [
            key,
            this.copyOf(inner),
          ]),
        )
      : value;
  }

  private sensors(): Record<string, unknown> | null {
    return this.isPlainObject(this.document) &&
      this.isPlainObject(this.document.sensors)
      ? this.document.sensors
      : null;
  }

  entry(name: string): SensorConfigEntry {
    return new SensorConfigEntry(this.sensors()?.[name]);
  }

  retiredSensors(): SettingFault[] {
    const sensors = this.sensors();
    const faults: SettingFault[] = [];

    if (sensors === null) {
      return faults;
    }

    if ("duplication" in sensors) {
      faults.push({
        path: ["sensors", "duplication"],
        message:
          "config/sensors/duplication was removed: the structure sensor checks duplication, set under sensors.structure.duplication; move its settings there (threshold, min_lines, pair_min_lines, min_nodes), or set sensors.structure.duplication to false to switch it off, and delete the sensors.duplication key",
      });
    }

    if (this.entry("unused-exports").isSettingsMapping()) {
      faults.push({
        path: ["sensors", "unused-exports"],
        message:
          "config/sensors/unused-exports was removed: it is now the structure warning unused_exports; add unused_exports: true under sensors.structure.warnings, move any entry_points it listed under warnings.orphan.entry_points, and delete the sensors.unused-exports key",
      });
    }

    return faults;
  }

  withoutRetiredSensors(): unknown {
    if (this.sensors() === null) {
      return this.document;
    }

    const retired = this.retiredSensors();

    if (retired.length === 0) {
      return this.document;
    }

    const copy = this.copyOf(this.document) as Record<string, unknown>;
    const sensors = copy.sensors as Record<string, unknown>;

    for (const fault of retired) {
      delete sensors[fault.path[1] as string];
    }

    return copy;
  }

  withMovedDuplication(): MovedDuplication {
    const document = this.document;
    const sensorsIn = this.sensors();

    if (sensorsIn === null || !("duplication" in sensorsIn)) {
      return { document, messages: [] };
    }

    const copy = this.copyOf(document) as Record<string, unknown>;
    const sensors = copy.sensors as Record<string, unknown>;
    const moved = sensors.duplication;

    delete sensors.duplication;

    if (moved === false) {
      sensors.structure = this.isPlainObject(sensors.structure)
        ? { duplication: false, ...sensors.structure }
        : sensors.structure === undefined
          ? { duplication: false }
          : sensors.structure;
    } else if (this.isPlainObject(moved)) {
      const unknown = Object.keys(moved)
        .filter((key) => !DUPLICATION_KEYS.includes(key))
        .sort();

      if (unknown.length > 0) {
        return {
          document,
          messages: [
            `config/sensors/duplication unknown setting: ${unknown.join(", ")}`,
          ],
        };
      }

      const present = DUPLICATION_KEYS.filter((key) => key in moved);
      const structure = sensors.structure;

      if (present.length > 0 && structure === undefined) {
        sensors.structure = {
          duplication: Object.fromEntries(
            present.map((key) => [key, moved[key]]),
          ),
        };
      } else if (
        present.length > 0 &&
        this.isPlainObject(structure) &&
        !("duplication" in structure)
      ) {
        structure.duplication = Object.fromEntries(
          present.map((key) => [key, moved[key]]),
        );
      }
    } else if (moved !== null) {
      return {
        document,
        messages: ["config/sensors/duplication must be a section or false"],
      };
    }

    if (Object.keys(sensors).length === 0) {
      delete copy.sensors;
    }

    return { document: copy, messages: [] };
  }
}
