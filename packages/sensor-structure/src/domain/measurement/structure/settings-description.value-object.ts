import type { StructureSettings } from "./structure-settings.value-object.js";

export class SettingsDescription {
  constructor(private readonly settings: StructureSettings) {}

  text(): string {
    const { settings } = this;
    const w = settings.warnings;
    const entries =
      settings.entry_points.length > 0
        ? `, entry_points ${settings.entry_points.length}`
        : "";
    const annotations =
      settings.entry_annotations.length > 0
        ? `, entry_annotations ${settings.entry_annotations.length}`
        : "";

    return `cycle ${this.on(w.cycle)}, orphan ${this.on(w.orphan)}, unused_exports ${this.on(w.unused_exports)}, private_imports ${this.on(w.private_imports)}, long_function ${this.on(w.long_function)}, long_function_limit ${settings.long_function_limit}, complexity ${this.on(w.complexity)}, complexity_limit ${settings.complexity_limit}${entries}${annotations}`;
  }

  private on(value: boolean): string {
    return value ? "on" : "off";
  }
}
