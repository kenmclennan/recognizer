import { InvalidRequest } from "../invalid-request.js";
import { PluginName } from "../shared/plugin-name.value-object.js";
import type { PublishedValues } from "./survey-answer.js";

export const REGISTRATION_KEY = "sensors.<name>.command";

export type KeyType =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "enum"
  | "path";

export interface KeyEntry {
  key: string;
  type: KeyType;
  values?: string[];
  multi?: boolean;
  default?: string | number | boolean;
  defaults?: Record<string, string | number | boolean>;
  default_text?: string;
  minimum?: number;
  exclusiveMinimum?: number;
  maximum?: number;
  exclusiveMaximum?: number;
  off?: boolean;
  retired?: string;
  replaces?: string;
  description: string;
  example: string;
}

export type PublishedKeyValues = readonly (PublishedValues[number] &
  Partial<
    Omit<KeyEntry, "key" | "values" | "retired" | "description" | "example">
  >)[];

export interface SectionEntry {
  key: string;
  shape: "map-entry" | "list-entry";
  identity?: string;
  description: string;
  example: string;
}

export interface KeySchema {
  keys_version: 1;
  owner: string;
  placeholders: Record<string, string>;
  sections: SectionEntry[];
  keys: KeyEntry[];
}

export type Segment =
  | { literal: string }
  | { placeholder: string; pattern: RegExp };

export interface PublishedKey extends KeyEntry {
  owner: string;
  segments: Segment[];
}

export interface PublishedSection extends SectionEntry {
  owner: string;
  segments: Segment[];
}

export interface PublishedKeys {
  keys: PublishedKey[];
  sections: PublishedSection[];
  notAnswering: string | null;
  subject: "config" | "policy";
}

const SENSOR_NAME = PluginName.BOUNDED_PATTERN;

const PROGRAM_NAME = `^recognizer-(scan|sense|describe)-${PluginName.BODY}$`;

export const CORE_KEYS: KeySchema = {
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

function compile(
  owner: string,
  placeholders: Record<string, string>,
  key: string,
): Segment[] {
  return key.split(".").map((part): Segment => {
    const match = /^<([a-z][a-z0-9_]*)>$/.exec(part);

    if (match === null) {
      return { literal: part };
    }

    const name = match[1] as string;
    const pattern = placeholders[name];

    if (pattern === undefined) {
      throw new Error(
        `${owner}: key ${key} uses the placeholder <${name}> that it does not define`,
      );
    }

    return { placeholder: name, pattern: new RegExp(pattern) };
  });
}

function literals(segments: Segment[]): number {
  return segments.filter((segment) => "literal" in segment).length;
}

function overlaps(a: Segment, b: Segment): boolean {
  if ("literal" in a && "literal" in b) {
    return a.literal === b.literal;
  }

  if ("literal" in a && "placeholder" in b) {
    return b.pattern.test(a.literal) && !a.literal.includes(".");
  }

  if ("placeholder" in a && "literal" in b) {
    return a.pattern.test(b.literal) && !b.literal.includes(".");
  }

  return true;
}

function collide(a: PublishedKey, b: PublishedKey): boolean {
  return (
    a.segments.length === b.segments.length &&
    literals(a.segments) === literals(b.segments) &&
    a.segments.every((segment, at) =>
      overlaps(segment, b.segments[at] as Segment),
    )
  );
}

export function publish(
  schemas: KeySchema[],
  subject: "config" | "policy",
): PublishedKeys {
  const keys: PublishedKey[] = [];
  const sections: PublishedSection[] = [];

  for (const schema of schemas) {
    for (const key of schema.keys) {
      keys.push({
        ...key,
        owner: schema.owner,
        segments: compile(schema.owner, schema.placeholders, key.key),
      });
    }

    for (const section of schema.sections) {
      sections.push({
        ...section,
        owner: schema.owner,
        segments: compile(schema.owner, schema.placeholders, section.key),
      });
    }
  }

  for (const [at, a] of keys.entries()) {
    for (const b of keys.slice(at + 1)) {
      if (collide(a, b)) {
        throw new Error(
          `the key schemas publish keys that match the same typed key: ${a.key} (${a.owner}) and ${b.key} (${b.owner})`,
        );
      }
    }
  }

  return { keys, sections, notAnswering: null, subject };
}

export function notAnsweringLine(program: string, reason: string): string {
  return `${program} did not answer: ${reason}`;
}

export interface Resolved {
  key: PublishedKey;
}

export type Lookup<T> = { found: T } | { reason: string };

function matchSegments(
  segments: Segment[],
  typed: string[],
): { matched: true } | { matched: false; miss: string | null } {
  if (segments.length !== typed.length) {
    return { matched: false, miss: null };
  }

  let miss: string | null = null;

  for (const [at, segment] of segments.entries()) {
    const part = typed[at] as string;

    if ("literal" in segment) {
      if (segment.literal !== part) {
        return { matched: false, miss: null };
      }
    } else if (!segment.pattern.test(part)) {
      miss ??= `${part} is not a valid <${segment.placeholder}>: it must match ${segment.pattern.source}`;
    }
  }

  return miss === null ? { matched: true } : { matched: false, miss };
}

function best<T extends { segments: Segment[]; owner: string; key: string }>(
  candidates: T[],
  typed: string[],
): Lookup<T> {
  const hits = candidates.filter(
    (candidate) => matchSegments(candidate.segments, typed).matched,
  );

  if (hits.length === 0) {
    const misses = candidates.flatMap((candidate) => {
      const outcome = matchSegments(candidate.segments, typed);

      return !outcome.matched && outcome.miss !== null ? [outcome.miss] : [];
    });

    return { reason: misses[0] ?? "no such key" };
  }

  const top = Math.max(...hits.map((hit) => literals(hit.segments)));
  const winners = hits.filter((hit) => literals(hit.segments) === top);

  if (winners.length > 1) {
    const [a, b] = winners as [T, T];

    throw new InvalidRequest([
      `the key schemas publish keys that match ${typed.join(".")} equally: ${a.key} (${a.owner}) and ${b.key} (${b.owner})`,
    ]);
  }

  return { found: winners[0] as T };
}

export function findKey(
  published: PublishedKeys,
  typed: string[],
): Lookup<PublishedKey> {
  return best(published.keys, typed);
}

export function findSection(
  published: PublishedKeys,
  typed: string[],
): Lookup<PublishedSection> {
  return best(published.sections, typed);
}

export function sectionAt(
  published: PublishedKeys,
  typed: string[],
): PublishedSection | null {
  const lookup = findSection(published, typed);

  return "found" in lookup ? lookup.found : null;
}

export function describeConstraints(entry: KeyEntry): string {
  const parts: string[] = [];

  if (entry.type === "enum") {
    parts.push(`one of ${(entry.values ?? []).join(", ")}`);
  } else {
    parts.push(entry.type);
  }

  if (entry.minimum !== undefined) {
    parts.push(`at least ${entry.minimum}`);
  }

  if (entry.exclusiveMinimum !== undefined) {
    parts.push(`above ${entry.exclusiveMinimum}`);
  }

  if (entry.maximum !== undefined) {
    parts.push(`at most ${entry.maximum}`);
  }

  if (entry.exclusiveMaximum !== undefined) {
    parts.push(`below ${entry.exclusiveMaximum}`);
  }

  if (entry.off === true) {
    parts.push("or false to switch it off");
  }

  const text = parts.join(", ");
  const constraints = entry.multi === true ? `list of ${text}` : text;

  if (entry.default !== undefined) {
    return `${constraints}, default ${entry.default}`;
  }

  if (entry.defaults !== undefined) {
    const figures = Object.entries(entry.defaults)
      .map(([name, value]) => `${name} ${value}`)
      .join(", ");

    return `${constraints}, default ${figures}`;
  }

  if (entry.default_text !== undefined) {
    return `${constraints}, default: ${entry.default_text}`;
  }

  return constraints;
}

export function compileKeySchema(schema: KeySchema): void {
  for (const entry of [...schema.keys, ...schema.sections]) {
    compile(schema.owner, schema.placeholders, entry.key);
  }
}
