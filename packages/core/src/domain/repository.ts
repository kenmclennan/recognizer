import type {
  Call,
  Dependency,
  EdgeKey,
  Library,
  TestImport,
  UnresolvedImport,
} from "./dependency.js";
import type { Extraction } from "./extraction.js";
import type { File } from "./file.js";
import { Folder } from "./folder.js";
import { type Breach, InvalidEntity } from "./invalid-entity.js";

export interface RepositoryParts {
  readonly files?: readonly File[];
  readonly dependencies?: readonly Dependency[];
  readonly libraries?: readonly Library[];
  readonly calls?: readonly Call[];
  readonly unresolvedImports?: readonly UnresolvedImport[];
  readonly testImports?: readonly TestImport[];
  readonly extractions?: readonly Extraction[];
}

export interface FindingTargets {
  readonly files: readonly string[];
  readonly members?: readonly {
    readonly file: string;
    readonly name: string;
  }[];
}

export class Repository {
  readonly folders: readonly Folder[];
  readonly files: readonly File[];
  readonly dependencies: readonly Dependency[];
  readonly libraries: readonly Library[];
  readonly calls: readonly Call[];
  readonly unresolvedImports: readonly UnresolvedImport[];
  readonly testImports: readonly TestImport[];
  readonly extractions: readonly Extraction[];
  readonly #index: Map<string, File[]>;
  readonly #folderIndex: Map<string, Folder>;

  private constructor(parts: RepositoryParts) {
    this.files = parts.files ?? [];
    this.dependencies = parts.dependencies ?? [];
    this.libraries = parts.libraries ?? [];
    this.calls = parts.calls ?? [];
    this.unresolvedImports = parts.unresolvedImports ?? [];
    this.testImports = parts.testImports ?? [];
    this.extractions = parts.extractions ?? [];
    this.folders = Folder.derive(this.files.map(({ path }) => path));
    this.#index = new Map();
    this.#folderIndex = new Map(
      this.folders.map((folder) => [folder.path, folder]),
    );

    const breaches: Breach[] = [];

    for (const file of this.files) {
      const at = this.#index.get(file.path) ?? [];

      if (at.some((one) => one.language === file.language)) {
        breaches.push({
          rule: "a path is repeated within one language",
          value: `${file.path} (${file.language})`,
        });
      }

      at.push(file);
      this.#index.set(file.path, at);
    }

    for (const dependency of this.dependencies) {
      for (const end of [dependency.from, dependency.to]) {
        const held = this.#index.get(end);

        if (
          held !== undefined &&
          !held.some((file) => file.language === dependency.language)
        ) {
          breaches.push({
            rule: "a dependency crosses languages",
            value: `${dependency.from} -> ${dependency.to} (${dependency.language})`,
          });
        }
      }
    }

    if (breaches.length > 0) {
      throw InvalidEntity.of("Repository", breaches);
    }
  }

  static of(parts: RepositoryParts = {}): Repository {
    return new Repository(parts);
  }

  static readonly empty: Repository = new Repository({});

  static join(parts: readonly Repository[]): Repository {
    return new Repository({
      files: parts.flatMap((part) => part.files),
      dependencies: parts.flatMap((part) => part.dependencies),
      libraries: parts.flatMap((part) => part.libraries),
      calls: parts.flatMap((part) => part.calls),
      unresolvedImports: parts.flatMap((part) => part.unresolvedImports),
      testImports: parts.flatMap((part) => part.testImports),
      extractions: parts.flatMap((part) => part.extractions),
    });
  }

  currentCommit(): string | null {
    for (const extraction of this.extractions) {
      if (typeof extraction.commit === "string") {
        return extraction.commit;
      }
    }

    return null;
  }

  #countedEdges(): Map<string, EdgeKey> {
    const edges = new Map<string, EdgeKey>();

    for (const { from, to, kind, countsAsEdge } of this.dependencies) {
      if (countsAsEdge) {
        edges.set(`${from}\u0000${to}\u0000${kind}`, { from, to, kind });
      }
    }

    return edges;
  }

  edgeChangesSince(
    earlier: Repository,
    among: ReadonlySet<string>,
  ): { removed: EdgeKey[]; added: EdgeKey[] } {
    const now = this.#countedEdges();
    const then = earlier.#countedEdges();
    const between = (edge: EdgeKey) =>
      among.has(edge.from) && among.has(edge.to);

    return {
      removed: [...then]
        .filter(([key, edge]) => between(edge) && !now.has(key))
        .map(([, edge]) => edge),
      added: [...now]
        .filter(([key, edge]) => between(edge) && !then.has(key))
        .map(([, edge]) => edge),
    };
  }

  newNeighboursOf(earlier: Repository, inView: ReadonlySet<string>): string[] {
    const pairsThen = new Set<string>();

    for (const { from, to } of earlier.#countedEdges().values()) {
      pairsThen.add(`${from}\u0000${to}`);
    }

    const relevant = new Set<string>();

    for (const { from, to } of this.#countedEdges().values()) {
      const toView = inView.has(to) && !inView.has(from);
      const fromView = inView.has(from) && !inView.has(to);
      const outside = toView ? from : fromView ? to : null;

      if (outside !== null && !pairsThen.has(`${from}\u0000${to}`)) {
        relevant.add(outside);
      }
    }

    return [...relevant].sort((a, b) => a.localeCompare(b));
  }

  file(path: string, language?: string): File | undefined {
    const held = this.#index.get(path);

    return language === undefined
      ? held?.[0]
      : held?.find((file) => file.language === language);
  }

  filesAt(path: string): readonly File[] {
    return this.#index.get(path) ?? [];
  }

  hasFile(path: string): boolean {
    return this.#index.has(path);
  }

  folder(path: string): Folder | undefined {
    return this.#folderIndex.get(path);
  }

  filesIn(folderPath: string): File[] {
    return this.files.filter((file) => file.folder === folderPath);
  }

  dependentsOf(path: string): Dependency[] {
    return this.dependencies.filter((dependency) => dependency.to === path);
  }

  dependenciesOf(path: string): Dependency[] {
    return this.dependencies.filter((dependency) => dependency.from === path);
  }

  scannedHashes(): Map<string, string> {
    const hashes = new Map<string, string>();

    for (const extraction of this.extractions) {
      for (const file of extraction.files) {
        hashes.set(file.path, file.hash);
      }
    }

    return hashes;
  }

  missingTargetsOf(targets: FindingTargets): string[] {
    const missing = new Set<string>();

    for (const path of targets.files) {
      if (!this.hasFile(path)) {
        missing.add(path);
      }
    }

    for (const member of targets.members ?? []) {
      const files = this.filesAt(member.file);

      if (files.length === 0) {
        missing.add(member.file);
      } else if (!files.some((file) => file.holdsMemberNamed(member.name))) {
        missing.add(`${member.file}:${member.name}`);
      }
    }

    return [...missing];
  }

  holdsTargetsOf(finding: FindingTargets): boolean {
    return this.missingTargetsOf(finding).length === 0;
  }
}
