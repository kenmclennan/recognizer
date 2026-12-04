import { ReadTestReportsUseCase, type Say } from "@recognizer/core";
import { TestHashesAdapter } from "../src/adapters/filesystem/filesystem-test-hashes-adapter.js";
import { FindingsAdapter } from "../src/adapters/filesystem/findings-adapter.js";
import { RepositoryFilesAdapter } from "../src/adapters/filesystem/repository-files-adapter.js";
import { SourceFilesAdapter } from "../src/adapters/filesystem/source-files-adapter.js";
import { TestReportsAdapter } from "../src/adapters/plugins/test-reports-adapter.js";
import { DigestAdapter } from "../src/adapters/system/digest-adapter.js";
import type { Io } from "../src/cli.js";
import { FIXTURE_LANGUAGES } from "./language-behaviour-fixture.js";

export function analysisPortsOf(io: Io) {
  return {
    source: new SourceFilesAdapter(io),
    repositoryFiles: new RepositoryFilesAdapter(io),
    digest: new DigestAdapter(),
    findings: new FindingsAdapter(io),
    languages: { rules: () => FIXTURE_LANGUAGES },
  };
}

export function testHashesOf(io: Io): TestHashesAdapter {
  return new TestHashesAdapter({
    source: new SourceFilesAdapter(io),
    repositoryFiles: new RepositoryFilesAdapter(io),
    testReports: new ReadTestReportsUseCase(new TestReportsAdapter(io)),
    languages: { rules: () => FIXTURE_LANGUAGES },
  });
}

export function sayOf(io: Io): Say {
  return (stream, text) =>
    stream === "stderr" ? io.stderr(text) : io.stdout(text);
}
