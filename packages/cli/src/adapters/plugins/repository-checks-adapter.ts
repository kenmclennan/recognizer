import {
  type ConfigDocumentRead,
  type InstalledPlugin,
  PolicyDocument,
  type PolicyFacts,
  type PublishedKeyValues,
  type Repository,
  type RepositoryChecks,
  RepositoryRoot,
  type SuitesRead,
} from "@recognizer/core";
import { parse } from "yaml";
import type { Io } from "../../cli.js";
import { SensorSettings, schemaMessages } from "../../config-parse.js";
import { detectLanguages } from "../../detect.js";
import { errorText } from "../../errors.js";
import { languageRulesOf } from "../../scanners.js";
import {
  configFile,
  policyFile,
  readConfig,
} from "../filesystem/config-files.js";
import { readCachedRepository } from "../filesystem/scan-cache-adapter.js";
import { SourceFilesAdapter } from "../filesystem/source-files-adapter.js";
import { GitAdapter } from "../git/git-adapter.js";
import { KeyOwnersAdapter } from "./key-owners-adapter.js";

function readIfPresent(io: Io, file: string): string | null {
  return io.exists(file) ? io.readFile(file) : null;
}

export class RepositoryChecksAdapter implements RepositoryChecks {
  private static readonly ABSENT: ReadonlySet<string> = new Set([
    "ENOENT",
    "ENOTDIR",
  ]);

  readonly configDisplayName = `${RepositoryRoot.FOLDER}/config.yaml`;
  readonly policyDisplayName = `${RepositoryRoot.FOLDER}/policy.yaml`;

  private readonly git: GitAdapter;
  private readonly files: SourceFilesAdapter;

  constructor(private readonly io: Io) {
    this.git = new GitAdapter(io);
    this.files = new SourceFilesAdapter(io);
  }

  readCached(root: RepositoryRoot, language: string): Repository | null {
    return readCachedRepository(this.io, root.value, language);
  }

  currentHash(root: RepositoryRoot, file: string): string | null {
    return this.files.hashOf(root, file);
  }

  commit(root: RepositoryRoot): string | null {
    return this.git.commit(root);
  }

  dirtyPaths(root: RepositoryRoot): readonly string[] | null {
    return this.git.dirtyPaths(root);
  }

  isDirectory(root: RepositoryRoot): boolean {
    try {
      this.io.readDir(root.value);
    } catch (error) {
      if (
        RepositoryChecksAdapter.ABSENT.has(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      ) {
        return false;
      }

      throw error;
    }

    return true;
  }

  languages(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): string[] {
    return detectLanguages(this.io, root.value, languageRulesOf(scanners));
  }

  configDocument(root: RepositoryRoot): ConfigDocumentRead {
    const text = readIfPresent(this.io, configFile(root.value));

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

  publishedKeys(root: RepositoryRoot): PublishedKeyValues {
    return new KeyOwnersAdapter(this.io).schemas(root).schema.keys;
  }

  policyFacts(root: RepositoryRoot): PolicyFacts {
    const text = readIfPresent(this.io, policyFile(root.value));

    if (text === null) {
      return { kind: "absent" };
    }

    let document: unknown;

    try {
      document = parse(text);
    } catch (error) {
      return {
        kind: "read",
        keys: [],
        parsed: {
          ok: false,
          messages: [
            PolicyDocument.policyNotYamlMessage((error as Error).message),
          ],
        },
      };
    }

    return {
      kind: "read",
      keys:
        typeof document === "object" && document !== null
          ? Object.keys(document)
          : [],
      parsed: PolicyDocument.of(document).read(),
    };
  }

  sensorSettings(root: RepositoryRoot, name: string): Record<string, unknown> {
    return SensorSettings.of(
      readConfig(this.io, root.value, ["sensors"]),
      name,
      JSON,
    ).values();
  }

  suites(root: RepositoryRoot): SuitesRead {
    try {
      return {
        kind: "read",
        suites: readConfig(this.io, root.value, ["tests"])?.tests,
      };
    } catch (error) {
      return { kind: "unreadable", message: errorText(error) };
    }
  }
}
