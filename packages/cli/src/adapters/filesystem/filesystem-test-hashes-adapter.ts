import {
  LanguageBehaviour,
  type PublishedLanguages,
  type ReadTestReports,
  type RepositoryFiles,
  type RepositoryRoot,
  SOURCE_LISTING,
  type SourceFiles,
  type TestHashes,
  type TestHashesRead,
} from "@recognizer/core";

export interface TestHashesPorts {
  readonly source: Pick<SourceFiles, "hashOf">;
  readonly repositoryFiles: RepositoryFiles;
  readonly testReports: ReadTestReports;
  readonly languages: PublishedLanguages;
}

export class TestHashesAdapter implements TestHashes {
  constructor(private readonly ports: TestHashesPorts) {}

  published(): boolean {
    return this.ports.languages
      .rules()
      .some((rule) => (rule.test_files ?? []).length > 0);
  }

  read(
    root: RepositoryRoot,
    known: ReadonlyMap<string, string>,
  ): TestHashesRead {
    const listing = this.ports.repositoryFiles.list(root, SOURCE_LISTING);

    if (listing.from === "none") {
      return {
        kind: "unreadable",
        reason: listing.warning ?? "the repository's files could not be listed",
      };
    }

    const reported = this.ports.testReports.entries(root);

    if (reported.kind === "failed") {
      return { kind: "unreadable", reason: reported.reason };
    }

    const hashes = this.fileHashes(root, listing.paths, known);

    for (const [key, hash] of reported.entries) {
      hashes.set(key, hash);
    }

    return { kind: "read", hashes };
  }

  private fileHashes(
    root: RepositoryRoot,
    paths: readonly string[],
    known: ReadonlyMap<string, string>,
  ): Map<string, string> {
    const behaviour = new LanguageBehaviour(this.ports.languages.rules());
    const hashes = new Map<string, string>();
    const listed = [...new Set(paths.filter((path) => path !== ""))];

    for (const path of listed.filter((one) => behaviour.isTestFile(one))) {
      const knownHash = known.get(path);
      const hash =
        knownHash !== undefined && knownHash !== ""
          ? knownHash
          : this.ports.source.hashOf(root, path);

      if (hash !== null && hash !== undefined) {
        hashes.set(path, hash);
      }
    }

    return hashes;
  }
}
