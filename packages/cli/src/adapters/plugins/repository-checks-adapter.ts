import {
  type CachedScansState,
  type ConfigDocumentRead,
  type InstalledPlugin,
  type PolicyFacts,
  type PolicyParse,
  type PublishedKeyValues,
  ReadCachedScansUseCase,
  type RepositoryChecks,
  RepositoryRoot,
} from "@recognizer/core";
import { parse } from "yaml";
import type { Io } from "../../cli.js";
import { SensorSettings, schemaMessages } from "../../config-parse.js";
import { detectLanguages } from "../../detect.js";
import { InputError } from "../../errors.js";
import { languageRulesOf } from "../../scanners.js";
import {
  configFile,
  policyFile,
  readConfig,
} from "../filesystem/config-files.js";
import { parsePolicy } from "../filesystem/policy-translator.js";
import { readCachedRepository } from "../filesystem/scan-cache-adapter.js";
import { SourceFilesAdapter } from "../filesystem/source-files-adapter.js";
import { GitAdapter } from "../git/git-adapter.js";
import { KeyOwnersAdapter } from "./key-owners-adapter.js";

function topLevelKeys(text: string): string[] {
  let document: unknown;

  try {
    document = parse(text);
  } catch {
    return [];
  }

  return typeof document === "object" && document !== null
    ? Object.keys(document)
    : [];
}

function parsedPolicy(text: string): PolicyParse {
  try {
    return { ok: true, rules: parsePolicy(text) };
  } catch (error) {
    return {
      ok: false,
      messages:
        error instanceof InputError
          ? error.messages
          : [(error as Error).message],
    };
  }
}

function readIfPresent(io: Io, file: string): string | null {
  return io.exists(file) ? io.readFile(file) : null;
}

export class RepositoryChecksAdapter implements RepositoryChecks {
  readonly configDisplayName = `${RepositoryRoot.FOLDER}/config.yaml`;
  readonly policyDisplayName = `${RepositoryRoot.FOLDER}/policy.yaml`;

  constructor(private readonly io: Io) {}

  scansState(root: string, languages: readonly string[]): CachedScansState {
    const git = new GitAdapter(this.io);
    const files = new SourceFilesAdapter(this.io);

    return new ReadCachedScansUseCase(
      {
        readCached: (at, language) =>
          readCachedRepository(this.io, at.value, language),
        currentHash: (at, file) => files.hashOf(at.value, file),
      },
      git,
    ).stateOf(RepositoryRoot.of(root), languages);
  }

  isDirectory(root: string): boolean {
    try {
      this.io.readDir(root);

      return true;
    } catch {
      return false;
    }
  }

  languages(root: string, scanners: readonly InstalledPlugin[]): string[] {
    return detectLanguages(this.io, root, languageRulesOf(scanners));
  }

  configDocument(root: string): ConfigDocumentRead {
    const text = readIfPresent(this.io, configFile(root));

    if (text === null) {
      return { kind: "absent" };
    }

    try {
      return { kind: "parsed", document: parse(text) ?? {} };
    } catch (error) {
      return { kind: "unparseable", message: (error as Error).message };
    }
  }

  configSchemaMessages(document: unknown): string[] {
    return schemaMessages(document);
  }

  publishedKeys(root: string): PublishedKeyValues {
    return new KeyOwnersAdapter(this.io).schemas(RepositoryRoot.of(root)).schema
      .keys;
  }

  policyFacts(root: string): PolicyFacts {
    const text = readIfPresent(this.io, policyFile(root));

    if (text === null) {
      return { kind: "absent" };
    }

    return {
      kind: "read",
      keys: topLevelKeys(text),
      parsed: parsedPolicy(text),
    };
  }

  sensorSettings(root: string, name: string): Record<string, unknown> {
    return SensorSettings.of(
      readConfig(this.io, root, ["sensors"]),
      name,
      JSON,
    ).values();
  }

  suites(root: string): readonly unknown[] | undefined {
    try {
      return readConfig(this.io, root, ["tests"])?.tests;
    } catch {
      return undefined;
    }
  }
}
