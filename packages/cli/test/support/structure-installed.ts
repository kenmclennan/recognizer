import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type KeyEntry,
  type KeySchema,
  type PlaceholderDeclaration,
  placeholderPattern,
} from "@recognizer/core";
import { REPO } from "../helpers.js";
import type { FakeOptions } from "./scan-fake-io.js";

export const STRUCTURE_PROGRAM = "recognizer-sense-structure";

export function structureManifestText(): string {
  return readFileSync(join(REPO, "fixtures/structure/manifest.json"), "utf8");
}

export function structureInstalled(
  options: FakeOptions = {},
): Pick<FakeOptions, "onPath" | "programs"> {
  return {
    onPath: [...(options.onPath ?? []), STRUCTURE_PROGRAM],
    programs: {
      ...options.programs,
      [STRUCTURE_PROGRAM]: (args) =>
        args.at(-1) === "manifest"
          ? { stdout: structureManifestText() }
          : undefined,
    },
  };
}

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

export function structureKeySchema(): KeySchema {
  const manifest = JSON.parse(structureManifestText()) as {
    name: string;
    placeholders: Record<string, PlaceholderDeclaration>;
    settings: KeyEntry[];
  };

  return {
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
}
