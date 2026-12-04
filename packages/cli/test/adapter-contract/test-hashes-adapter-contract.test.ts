import { RepositoryRoot, type TestHashes } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { ReadTestReportsUseCase } from "../../../core/src/index.js";
import { createFakes, type Fakes } from "../../../core/test/fakes/container.js";
import { FakeTestHashes } from "../../../core/test/fakes/fake-test-hashes.js";
import { FIXTURE_LANGUAGES } from "../../../core/test/fakes/fixture-languages.js";
import { TestHashesAdapter } from "../../src/adapters/filesystem/filesystem-test-hashes-adapter.js";

const ROOT = "/r";
const AT = RepositoryRoot.of(ROOT);

const MAKERS: [string, (fakes: Fakes) => TestHashes][] = [
  [
    "TestHashesAdapter",
    (fakes) =>
      new TestHashesAdapter({
        ...fakes,
        testReports: new ReadTestReportsUseCase(fakes.testReports),
      }),
  ],
  [
    "FakeTestHashes",
    (fakes) =>
      new FakeTestHashes({
        ...fakes,
        testReports: new ReadTestReportsUseCase(fakes.testReports),
      }),
  ],
];

describe.each(MAKERS)("%s", (_, make) => {
  function world() {
    const fakes = createFakes();

    return { fakes, hashes: make(fakes) };
  }

  it("a_listing_that_fails_reads_as_unreadable_never_as_no_tests", () => {
    const { fakes, hashes } = world();

    fakes.repositoryFiles.listed = null;

    expect(hashes.read(AT, new Map()).kind).toBe("unreadable");
    expect(fakes.repositoryFiles.calls).toEqual(["list"]);
  });

  it("a_failed_test_report_reads_as_unreadable_with_its_reason", () => {
    const { fakes, hashes } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "h");
    fakes.testReports.reported = null;

    expect(hashes.read(AT, new Map())).toEqual({
      kind: "unreadable",
      reason: "the test report failed",
    });
  });

  it("takes a known hash over the disk and reads the disk otherwise", () => {
    const { fakes, hashes } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py", "tests/c.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");
    fakes.source.hashes.set(`${ROOT}/tests/c.py`, "disk-c");

    expect(
      hashes.read(
        AT,
        new Map([
          ["tests/a.py", "known-a"],
          ["tests/b.py", "known-b"],
          ["tests/c.py", ""],
        ]),
      ),
    ).toEqual({
      kind: "read",
      hashes: new Map([
        ["tests/a.py", "known-a"],
        ["tests/b.py", "known-b"],
        ["tests/c.py", "disk-c"],
      ]),
    });
    expect(fakes.source.calls).toContain("hashOf tests/c.py");
    expect(fakes.source.calls).not.toContain("hashOf tests/a.py");
  });

  it("skips a file it cannot read and a file that is not a test", () => {
    const { fakes, hashes } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py", "src/app.py"];
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");
    fakes.source.hashes.set(`${ROOT}/src/app.py`, "disk-app");

    expect(hashes.read(AT, new Map())).toEqual({
      kind: "read",
      hashes: new Map([["tests/b.py", "disk-b"]]),
    });
    expect(fakes.source.calls).toContain("hashOf tests/a.py");
  });

  it("adds a scanner's test report entries to the file hashes", () => {
    const { fakes, hashes } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.testReports.reported = new Map([["src/lib.rs#tests", "own"]]);

    expect(hashes.read(AT, new Map())).toEqual({
      kind: "read",
      hashes: new Map([
        ["tests/a.py", "disk-a"],
        ["src/lib.rs#tests", "own"],
      ]),
    });
  });

  it("is_published_only_when_an_installed_language_publishes_test_files", () => {
    const { fakes, hashes } = world();

    expect(hashes.published()).toBe(true);

    fakes.languages.given = FIXTURE_LANGUAGES.map(
      ({ test_files: _, ...rule }) => rule,
    );

    expect(hashes.published()).toBe(false);

    fakes.languages.given = [];

    expect(hashes.published()).toBe(false);
  });
});
