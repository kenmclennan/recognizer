import type { Repository } from "../repository.js";
import {
  type RepositoryFiles,
  SOURCE_LISTING,
} from "../shared/repository-files.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { Digest } from "./digest.port.js";
import { Freshness, type Measured } from "./freshness.value-object.js";
import { LanguageBehaviour } from "./language-behaviour.value-object.js";
import type { PublishedLanguages } from "./published-languages.port.js";
import type { SourceFiles } from "./source-files.port.js";
import type { TestReports } from "./test-reports.port.js";
import { Utf8Key } from "./utf8-key.value-object.js";

export interface TestsDigestPorts {
  readonly source: Pick<SourceFiles, "hashOf">;
  readonly repositoryFiles: RepositoryFiles;
  readonly digest: Digest;
  readonly testReports: TestReports;
  readonly languages: PublishedLanguages;
}

export class TestsDigest {
  constructor(private readonly ports: TestsDigestPorts) {}

  currentDigest(root: RepositoryRoot): string | null {
    const published = this.ports.languages
      .rules()
      .some((rule) => (rule.test_files ?? []).length > 0);

    return published ? this.hashOf(root, new Map()) : null;
  }

  current(root: RepositoryRoot, repository: Repository): string | null {
    return this.hashOf(root, repository.scannedHashes());
  }

  freshnessFor(
    root: RepositoryRoot,
    repository: Repository,
  ): (measured: Measured) => Freshness {
    let tests: string | null | undefined;

    return (measured) => {
      if (measured.tests !== undefined && tests === undefined) {
        tests = this.current(root, repository);
      }

      return new Freshness(repository, tests ?? null);
    };
  }

  hashOf(
    root: RepositoryRoot,
    known: ReadonlyMap<string, string>,
  ): string | null {
    const listing = this.ports.repositoryFiles.list(root, SOURCE_LISTING);

    if (listing.from === "none") {
      return null;
    }

    const listedPaths = [
      ...new Set(listing.paths.filter((path) => path !== "")),
    ];
    const hashes = new Map<string, string>();
    const behaviour = new LanguageBehaviour(this.ports.languages.rules());

    for (const path of listedPaths.filter((one) => behaviour.isTestFile(one))) {
      const knownHash = known.get(path);
      const hash =
        knownHash !== undefined && knownHash !== ""
          ? knownHash
          : this.ports.source.hashOf(root, path);

      if (hash !== null && hash !== undefined) {
        hashes.set(path, hash);
      }
    }

    const reported = this.ports.testReports.entries(root);

    if (reported.kind === "failed") {
      return null;
    }

    for (const [key, hash] of reported.entries) {
      hashes.set(key, hash);
    }

    const lines = [...hashes.keys()]
      .map((key) => Utf8Key.of(key))
      .sort((a, b) => a.compareTo(b))
      .map((key) => `${key.text}\t${hashes.get(key.text)}\n`);

    return this.ports.digest.sha256(lines.join(""));
  }
}
