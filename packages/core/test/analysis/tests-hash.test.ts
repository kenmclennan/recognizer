import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareUtf8,
  currentTestsDigest,
  currentTestsHash,
  freshnessFor,
  Repository,
  type TestsHashPorts,
  testsHashOf,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { FIXTURE_LANGUAGES } from "../fakes/fixture-languages.js";
import { ROOT } from "./analysis-world.js";

function world() {
  const fakes = createFakes();
  const ports: TestsHashPorts = {
    source: fakes.source,
    repositoryFiles: fakes.repositoryFiles,
    digest: fakes.digest,
    testReports: fakes.testReports,
    languages: fakes.languages,
  };

  return { fakes, ports };
}

function scannedAs(hashes: Record<string, string>): Repository {
  return {
    scannedHashes: () => new Map(Object.entries(hashes)),
  } as unknown as Repository;
}

describe("currentTestsHash", () => {
  it("returns null when the listing fails", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = null;

    expect(currentTestsHash(ports, ROOT, Repository.empty)).toBeNull();
    expect(fakes.repositoryFiles.calls).toEqual(["list"]);
  });

  it("prefers the scan's own hash over re-hashing a file", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");

    const digest = currentTestsHash(
      ports,
      ROOT,
      scannedAs({ "tests/a.py": "scanned-a" }),
    );

    expect(digest).toBe(
      fakes.digest.sha256("tests/a.py\tscanned-a\ntests/b.py\tdisk-b\n"),
    );
    expect(fakes.source.calls).not.toContain("hashOf tests/a.py");
    expect(fakes.source.calls).toContain("hashOf tests/b.py");
  });

  it("sorts an astral path after a BMP one", () => {
    const { fakes, ports } = world();
    const bmp = "tests/\u{ffff}.py";
    const astral = "tests/\u{10000}.py";

    fakes.repositoryFiles.listed = [astral, bmp];
    fakes.source.hashes.set(`${ROOT}/${bmp}`, "h1");
    fakes.source.hashes.set(`${ROOT}/${astral}`, "h2");

    expect(currentTestsHash(ports, ROOT, Repository.empty)).toBe(
      fakes.digest.sha256(`${bmp}\th1\n${astral}\th2\n`),
    );
  });

  it("returns null when a scanner's answer fails", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "h");

    expect(currentTestsHash(ports, ROOT, Repository.empty)).not.toBeNull();

    fakes.testReports.reported = null;

    expect(currentTestsHash(ports, ROOT, Repository.empty)).toBeNull();
  });

  it("combines a test report with the generic entries to the shared digest", () => {
    const { fakes, ports } = world();
    const expected = JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          "../../../../fixtures/sensors/tests-digest/expected.json",
        ),
        "utf8",
      ),
    ) as { digest: string; entries: Record<string, string> };
    const own = Object.entries(expected.entries).filter(([key]) =>
      key.includes("#"),
    );
    const generic = Object.entries(expected.entries).filter(
      ([key]) => !key.includes("#"),
    );

    fakes.testReports.reported = new Map(own);
    fakes.repositoryFiles.listed = [
      ...generic.map(([path]) => path),
      "src/lib.rs",
      "src/more.rs",
    ];

    for (const [path, hash] of generic) {
      fakes.source.hashes.set(`${ROOT}/${path}`, hash);
    }

    expect(currentTestsHash(ports, ROOT, Repository.empty)).toBe(
      expected.digest,
    );
  });
});

describe("testsHashOf", () => {
  it("takes a known hash over the disk and reads the disk otherwise", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py", "tests/c.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");
    fakes.source.hashes.set(`${ROOT}/tests/c.py`, "disk-c");

    const digest = testsHashOf(
      ports,
      ROOT,
      new Map([
        ["tests/a.py", "known-a"],
        ["tests/b.py", "known-b"],
        ["tests/c.py", ""],
      ]),
    );

    expect(digest).toBe(
      fakes.digest.sha256(
        "tests/a.py\tknown-a\ntests/b.py\tknown-b\ntests/c.py\tdisk-c\n",
      ),
    );
    expect(fakes.source.calls).toContain("hashOf tests/c.py");
    expect(fakes.source.calls).not.toContain("hashOf tests/a.py");
  });

  it("skips a file it cannot read", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py"];
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");

    expect(testsHashOf(ports, ROOT, new Map())).toBe(
      fakes.digest.sha256("tests/b.py\tdisk-b\n"),
    );
    expect(fakes.source.calls).toContain("hashOf tests/a.py");
  });

  it("currentTestsHash gives the same digest through the repository and through the known map", () => {
    const { fakes, ports } = world();
    const hashes = { "tests/a.py": "scanned-a" };

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py"];
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");

    expect(currentTestsHash(ports, ROOT, scannedAs(hashes))).toBe(
      testsHashOf(ports, ROOT, new Map(Object.entries(hashes))),
    );
    expect(testsHashOf(ports, ROOT, new Map(Object.entries(hashes)))).toBe(
      fakes.digest.sha256("tests/a.py\tscanned-a\ntests/b.py\tdisk-b\n"),
    );
  });
});

describe("currentTestsDigest", () => {
  it("gives_the_tests_digest_when_an_installed_language_publishes_test_files", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");

    const digest = currentTestsDigest(ports, ROOT);

    expect(digest).not.toBeNull();
    expect(digest).toBe(testsHashOf(ports, ROOT, new Map()));
  });

  it("is_null_without_listing_when_no_installed_language_publishes_test_files", () => {
    const published = world();

    published.fakes.repositoryFiles.listed = ["tests/a.py"];
    currentTestsDigest(published.ports, ROOT);

    expect(published.fakes.repositoryFiles.calls).toEqual(["list"]);

    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.languages.given = FIXTURE_LANGUAGES.map(
      ({ test_files: _, ...rule }) => rule,
    );

    expect(currentTestsDigest(ports, ROOT)).toBeNull();
    expect(fakes.repositoryFiles.calls).toEqual([]);

    fakes.languages.given = [];

    expect(currentTestsDigest(ports, ROOT)).toBeNull();
  });
});

describe("byte helpers", () => {
  it("compares by UTF-8 bytes", () => {
    expect(compareUtf8("\u{ffff}", "\u{10000}")).toBeLessThan(0);
    expect(compareUtf8("a", "a")).toBe(0);
    expect(compareUtf8("ab", "a")).toBeGreaterThan(0);
  });
});

describe("freshnessFor", () => {
  it("judges freshness with one listing", () => {
    const { fakes, ports } = world();
    const judge = freshnessFor(ports, ROOT, Repository.empty);

    judge({ inputs: {} });

    expect(fakes.source.calls).toEqual([]);

    judge({ inputs: {}, tests: "t" });
    judge({ inputs: {}, tests: "t" });

    expect(
      fakes.repositoryFiles.calls.filter((call) => call === "list"),
    ).toHaveLength(1);
  });
});
