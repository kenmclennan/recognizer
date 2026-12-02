import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type KeyEntry,
  type KeySchema,
  type PaneSensor,
  type PlaceholderDeclaration,
  placeholderPattern,
} from "../../src/index.js";

const MANIFEST = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "fixtures",
  "structure",
  "manifest.json",
);

const DISPLAY_FIELDS = new Set([
  "label",
  "labels",
  "unit",
  "units",
  "order",
  "limit",
  "section",
  "scope",
  "switch",
  "choices_by",
]);

interface StructureManifest {
  name: string;
  display: string;
  settings_title: string;
  runs_tests: boolean;
  placeholders: Record<string, PlaceholderDeclaration>;
  settings: KeyEntry[];
}

const manifest = JSON.parse(
  readFileSync(MANIFEST, "utf8"),
) as StructureManifest;

export const STRUCTURE_SENSOR: PaneSensor = {
  name: manifest.name,
  display: manifest.display,
  settings_title: manifest.settings_title,
  runs_tests: manifest.runs_tests,
  settings: manifest.settings,
};

export const STRUCTURE_KEYS: KeySchema = {
  keys_version: 1,
  owner: "sensors",
  placeholders: Object.fromEntries(
    Object.entries(manifest.placeholders).map(([name, declaration]) => [
      name,
      placeholderPattern(declaration),
    ]),
  ),
  sections: [],
  keys: manifest.settings.map(
    (entry) =>
      ({
        ...Object.fromEntries(
          Object.entries(entry).filter(([name]) => !DISPLAY_FIELDS.has(name)),
        ),
        key: `sensors.${manifest.name}.${entry.key}`,
      }) as KeyEntry,
  ),
};
