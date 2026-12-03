import { PluginName } from "../shared/plugin-name.value-object.js";
import type { DocumentParser } from "./document-validators.port.js";
import type { PluginKind } from "./plugin-manifest.value-object.js";

export const REGISTRATION_VERSION = 1;

export type RegistrationSource = "user" | "homebrew";

export interface RegisteredPlugin {
  readonly kind: PluginKind;
  readonly name: string;
  readonly command: string[];
  readonly manifest: string[];
  readonly source: RegistrationSource;
}

export type RegistrationEntry = Omit<RegisteredPlugin, "source">;

export interface RegistrationFile {
  readonly source: RegistrationSource;
  readonly path: string;
  readonly fileName: string;
  readonly text: string;
  readonly modified: number | null;
  readonly failure?: string;
}

export interface UnreadableRegistration {
  readonly path: string;
  readonly reason: string;
}

export interface RegistryEntries {
  readonly plugins: RegisteredPlugin[];
  readonly shadowed: RegisteredPlugin[];
  readonly unreadable: UnreadableRegistration[];
  readonly describer: RegisteredPlugin | null;
}

export type ParsedRegistration =
  | { readonly ok: true; readonly entry: RegistrationEntry }
  | { readonly ok: false; readonly reason: string };

export class RegistrationFileName {
  constructor(
    private readonly kind: PluginKind,
    private readonly name: string,
  ) {}

  text(): string {
    return `${this.kind}-${this.name}.json`;
  }
}

export class Registration {
  private static readonly KINDS: readonly PluginKind[] = [
    "scanner",
    "sensor",
    "describer",
  ];

  constructor(readonly entry: RegistrationEntry) {}

  fileName(): string {
    return new RegistrationFileName(this.entry.kind, this.entry.name).text();
  }

  serialized(): string {
    return `${JSON.stringify(
      {
        registration_version: REGISTRATION_VERSION,
        kind: this.entry.kind,
        name: this.entry.name,
        command: this.entry.command,
        manifest: this.entry.manifest,
      },
      null,
      2,
    )}\n`;
  }

  static read(
    fileName: string,
    text: string,
    parse: DocumentParser,
  ): ParsedRegistration {
    const read = parse(text);

    if (!read.parsed) {
      return { ok: false, reason: "it is not valid JSON" };
    }

    const value = read.document;

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { ok: false, reason: "it is not a JSON object" };
    }

    const record = value as Record<string, unknown>;

    if (record.registration_version !== REGISTRATION_VERSION) {
      return {
        ok: false,
        reason: `registration_version ${JSON.stringify(record.registration_version)} is not supported (expected ${REGISTRATION_VERSION})`,
      };
    }

    const { kind, name, command, manifest } = record;

    if (
      typeof kind !== "string" ||
      !Registration.KINDS.includes(kind as PluginKind)
    ) {
      return {
        ok: false,
        reason: "kind must be scanner, sensor or describer",
      };
    }

    if (typeof name !== "string" || PluginName.parse(name) === null) {
      return {
        ok: false,
        reason: `name must match ${PluginName.PATTERN.source} and be at most ${PluginName.MAX_LENGTH} characters`,
      };
    }

    if (!Registration.isWords(command)) {
      return {
        ok: false,
        reason: "command must be a non-empty array of non-empty strings",
      };
    }

    if (!Registration.isWords(manifest)) {
      return {
        ok: false,
        reason: "manifest must be a non-empty array of non-empty strings",
      };
    }

    const expected = new RegistrationFileName(kind as PluginKind, name).text();

    if (fileName !== expected) {
      return {
        ok: false,
        reason: `the file name ${fileName} disagrees with its kind and name (expected ${expected})`,
      };
    }

    return {
      ok: true,
      entry: { kind: kind as PluginKind, name, command, manifest },
    };
  }

  private static isWords(value: unknown): value is string[] {
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((word) => typeof word === "string" && word !== "")
    );
  }
}

interface Candidate {
  readonly entry: RegisteredPlugin;
  readonly modified: number | null;
}

export class RegistrationFiles {
  constructor(
    private readonly files: readonly RegistrationFile[],
    private readonly parse: DocumentParser,
  ) {}

  resolve(): RegistryEntries {
    const unreadable: UnreadableRegistration[] = [];
    const readable: Candidate[] = [];

    for (const file of this.files) {
      if (file.failure !== undefined) {
        unreadable.push({
          path: file.path,
          reason: `it could not be read: ${file.failure}`,
        });

        continue;
      }

      const parsed = Registration.read(file.fileName, file.text, this.parse);

      if (parsed.ok) {
        readable.push({
          entry: { ...parsed.entry, source: file.source },
          modified: file.modified,
        });
      } else {
        unreadable.push({ path: file.path, reason: parsed.reason });
      }
    }

    const shadowed: RegisteredPlugin[] = [];
    const winners = new Map<string, Candidate>();

    for (const item of readable) {
      const key = `${item.entry.kind}/${item.entry.name}`;
      const held = winners.get(key);

      if (held === undefined) {
        winners.set(key, item);
      } else if (item.entry.source === "user" && held.entry.source !== "user") {
        shadowed.push(held.entry);
        winners.set(key, item);
      } else {
        shadowed.push(item.entry);
      }
    }

    const survivors = [...winners.values()].sort((a, b) =>
      `${a.entry.kind}/${a.entry.name}`.localeCompare(
        `${b.entry.kind}/${b.entry.name}`,
      ),
    );
    const describers = survivors.filter(
      (item) => item.entry.kind === "describer",
    );
    let chosen: Candidate | null = null;

    for (const item of describers) {
      if (chosen === null || RegistrationFiles.newerThan(item, chosen)) {
        chosen = item;
      }
    }

    for (const item of describers) {
      if (item !== chosen) {
        shadowed.push(item.entry);
      }
    }

    return {
      plugins: survivors
        .map((item) => item.entry)
        .filter(
          (entry) =>
            entry.kind !== "describer" ||
            (chosen !== null && entry === chosen.entry),
        ),
      shadowed,
      unreadable,
      describer: chosen === null ? null : chosen.entry,
    };
  }

  private static newerThan(candidate: Candidate, held: Candidate): boolean {
    const left = candidate.modified;
    const right = held.modified;

    if (left === null) {
      return false;
    }

    if (right === null) {
      return true;
    }

    if (left !== right) {
      return left > right;
    }

    return candidate.entry.source === "user" && held.entry.source !== "user";
  }
}
