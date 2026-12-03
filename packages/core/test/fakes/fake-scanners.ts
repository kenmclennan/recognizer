import {
  type CachedScan,
  type ExtractCall,
  type ExtractResult,
  type InstalledScanner,
  InstalledScannerReads,
  type PluginFacts,
  Repository,
  type RepositoryRoot,
  type RunEntry,
  type Scanners,
} from "../../src/index.js";
import {
  cachePath,
  type FakeStructureRepository,
} from "./fake-structure-repository.js";
import { repositoryOf } from "./repository-of.js";

export interface InventedLanguage {
  modules: number;
  edges: number;
  fails: boolean;
  protocol?: number;
}

function entryFor(language: string, failure: string | null): RunEntry {
  return {
    name: language,
    command: [`${language}-scanner`],
    status: failure === null ? 0 : 1,
    outcome: failure === null ? "ok" : "failed",
    duration_ms: 1,
    stderr: "",
    ...(failure === null ? {} : { reason: failure }),
  };
}

export class FakeScanners implements Scanners {
  readonly languages = new Map<string, InventedLanguage>();
  readonly extracted: string[] = [];
  readonly log: string[];
  readonly cachedAt = new Map<string, string>();
  readonly versionProbes: string[] = [];
  readonly extractedWith: string[] = [];
  readonly hashes = new Map<string, string>();

  constructor(
    private readonly structure: FakeStructureRepository,
    log: string[],
  ) {
    this.log = log;
  }

  installedReads(): InstalledScannerReads {
    const invented = new Map(this.languages);

    return InstalledScannerReads.read(
      [...invented.keys()].map((language) => ({
        kind: "scanner",
        name: language,
        command: [`${language}-scanner`],
        manifest: [`${language}-scanner`, "manifest"],
        source: "user",
      })),
      ([command]) => {
        const language = (command as string).slice(0, -"-scanner".length);

        return {
          ok: true,
          manifest: {
            kind: "scanner",
            name: language,
            display: language,
            version: "0",
            protocol: invented.get(language)?.protocol ?? 7,
            install: `install ${language}`,
            check: false,
            long_running: false,
            units: [],
            settings: [],
            languages: [{ name: language }],
          },
        };
      },
    );
  }

  pluginFacts(): PluginFacts {
    return {
      protocol: 7,
      scanSchemaVersion: 1,
      scanBreakingVersions: [],
      findingsVersion: 1,
    };
  }

  detect(): string[] {
    return [...this.languages.keys()];
  }

  installedVersion(scanner: InstalledScanner): string | null {
    this.versionProbes.push(scanner.name);

    return "0";
  }

  cachedLanguages(root: RepositoryRoot): string[] {
    const prefix = `${root.value}/.recognizer/cache/scan.`;

    return [...this.structure.scans.keys()]
      .filter((path) => path.startsWith(prefix) && path.endsWith(".json"))
      .map((path) => path.slice(prefix.length, -".json".length))
      .sort();
  }

  readCached(root: RepositoryRoot, language: string): CachedScan {
    const scan = this.structure.scans.get(cachePath(root.value, language));

    if (scan === undefined) {
      return { kind: "absent" };
    }

    const commit = this.cachedAt.get(language);

    if (commit === undefined) {
      return { kind: "loaded", repository: scan };
    }

    return {
      kind: "loaded",
      repository: Repository.of({
        files: scan.files,
        dependencies: scan.dependencies,
        libraries: scan.libraries,
        calls: scan.calls,
        unresolvedImports: scan.unresolvedImports,
        testImports: scan.testImports,
        extractions: scan.extractions.map((extraction) => ({
          ...extraction,
          commit,
          modified: false,
          scanner: { ...extraction.scanner, version: "0" },
        })),
      }),
    };
  }

  scanFile(root: RepositoryRoot, language: string): string {
    return cachePath(root.value, language);
  }

  currentHash(_root: RepositoryRoot, file: string): string | null {
    return this.hashes.get(file) ?? null;
  }

  currentProtocol(): number {
    return 7;
  }

  extract(call: ExtractCall): Promise<ExtractResult> {
    this.extracted.push(call.language);
    this.extractedWith.push(call.scanner.name);
    this.log.push(`extract:${call.language}`);

    const invented = this.languages.get(call.language) as InventedLanguage;

    if (invented.fails) {
      return Promise.resolve({
        ok: false,
        entry: entryFor(call.language, "scanner-failed - exit 1"),
        reason: "scanner-failed",
        message: "exit 1",
      });
    }

    this.cachedAt.set(call.language, call.commit ?? "");

    return Promise.resolve({
      ok: true,
      entry: entryFor(call.language, null),
      repository: repositoryOf(
        Object.fromEntries(
          Array.from({ length: invented.modules }, (_, at) => [`f${at}`, ""]),
        ),
        [],
        call.language,
      ),
      modules: invented.modules,
      edges: invented.edges,
    });
  }
}
