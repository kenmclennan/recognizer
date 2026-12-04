import { PluginName } from "../shared/plugin-name.value-object.js";
import type { PublishedValues } from "./survey-answer.value-object.js";

export const REGISTRATION_KEY = "sensors.<name>.command";

export type KeyType =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "enum"
  | "path";

export interface KeyEntry {
  readonly key: string;
  readonly type: KeyType;
  readonly values?: string[];
  readonly multi?: boolean;
  readonly default?: string | number | boolean;
  readonly defaults?: Record<string, string | number | boolean>;
  readonly default_text?: string;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly maximum?: number;
  readonly exclusiveMaximum?: number;
  readonly off?: boolean;
  readonly retired?: string;
  readonly replaces?: string;
  readonly description: string;
  readonly example: string;
}

export type PublishedKeyValues = readonly (PublishedValues[number] &
  Partial<
    Omit<KeyEntry, "key" | "values" | "retired" | "description" | "example">
  >)[];

export interface SectionEntry {
  readonly key: string;
  readonly shape: "map-entry" | "list-entry";
  readonly identity?: string;
  readonly description: string;
  readonly example: string;
}

export interface KeySchema {
  readonly keys_version: 1;
  readonly owner: string;
  readonly placeholders: Record<string, string>;
  readonly sections: SectionEntry[];
  readonly keys: KeyEntry[];
}

export type Segment =
  | { literal: string }
  | { placeholder: string; pattern: RegExp };

export interface PublishedKey extends KeyEntry {
  readonly owner: string;
  readonly segments: Segment[];
}

export interface PublishedSection extends SectionEntry {
  readonly owner: string;
  readonly segments: Segment[];
}

export interface PublishedKeys {
  readonly keys: PublishedKey[];
  readonly sections: PublishedSection[];
  readonly notAnswering: string | null;
  readonly subject: "config" | "policy";
}

const SENSOR_NAME = PluginName.BOUNDED_PATTERN;

const PROGRAM_NAME = `^recognizer-(scan|sense|describe)-${PluginName.BODY}$`;

export class CoreKeys {
  schema(): KeySchema {
    return {
      keys_version: 1,
      owner: "recognizer",
      placeholders: {
        name: SENSOR_NAME,
        language: SENSOR_NAME,
        program: PROGRAM_NAME,
      },
      sections: [
        {
          key: "sensors.<name>",
          shape: "map-entry",
          description:
            "a sensor's settings; an empty one takes the sensor's defaults",
          example: "--add-section sensors.mine",
        },
      ],
      keys: [
        {
          key: "scanners.<language>",
          type: "string",
          description:
            "the scanner that reads a language when two installed scanners claim it, by its manifest name",
          example: "scanners.mylang mylang-alt",
        },
        {
          key: REGISTRATION_KEY,
          type: "string",
          multi: true,
          description:
            "the words of the command a registered sensor runs; {repository}, {commit} and {output} are filled in",
          example: "--add sensors.mine.command mine",
        },
      ],
    };
  }
}

export interface Resolved {
  readonly key: PublishedKey;
}

export type Lookup<T> = { found: T } | { reason: string };
