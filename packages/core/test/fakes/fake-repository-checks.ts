import type {
  CachedScan,
  ConfigDocumentRead,
  InstalledPlugin,
  PolicyFacts,
  PublishedKeyValues,
  RepositoryChecks,
  RepositoryRoot,
  SuitesRead,
} from "../../src/index.js";

export class FakeRepositoryChecks implements RepositoryChecks {
  readonly configDisplayName = ".recognizer/config.yaml";
  readonly policyDisplayName = ".recognizer/policy.yaml";
  readonly directories = new Set<string>();
  languageNames: string[] = [];
  configDocumentValue: ConfigDocumentRead = { kind: "absent" };
  schemaMessageList: string[] = [];
  keyList: PublishedKeyValues = [];
  policyFactsValue: PolicyFacts = { kind: "absent" };
  cachedScan: CachedScan = { kind: "absent" };
  head: string | null = null;
  dirty: readonly string[] | null = [];
  readonly hashes: Record<string, string> = {};
  scansReads = 0;
  keyReads = 0;
  suiteList: readonly unknown[] | undefined;
  suitesUnreadable: string | undefined;

  isDirectory(root: RepositoryRoot): boolean {
    return this.directories.has(root.value);
  }

  languages(
    _root: RepositoryRoot,
    _scanners: readonly InstalledPlugin[],
  ): string[] {
    return this.languageNames;
  }

  configDocument(): ConfigDocumentRead {
    return this.configDocumentValue;
  }

  configSchemaMessages(): string[] {
    return this.schemaMessageList;
  }

  publishedKeys(): PublishedKeyValues {
    this.keyReads += 1;

    return this.keyList;
  }

  policyFacts(): PolicyFacts {
    return this.policyFactsValue;
  }

  readCached(): CachedScan {
    this.scansReads += 1;

    return this.cachedScan;
  }

  currentHash(_root: RepositoryRoot, file: string): string | null {
    return this.hashes[file] ?? null;
  }

  commit(): string | null {
    return this.head;
  }

  dirtyPaths(): readonly string[] | null {
    return this.dirty;
  }

  suiteReads = 0;
  settingsByName: Record<string, Record<string, unknown>> = {};

  sensorSettings(_root: RepositoryRoot, name: string): Record<string, unknown> {
    return this.settingsByName[name] ?? {};
  }

  suites(): SuitesRead {
    this.suiteReads += 1;

    return this.suitesUnreadable === undefined
      ? { kind: "read", suites: this.suiteList }
      : { kind: "unreadable", message: this.suitesUnreadable };
  }
}
