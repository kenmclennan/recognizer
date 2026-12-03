import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  Repository,
  RepositoryRoot,
  TestsDigest,
  type TestsDigestPorts,
  Utf8Key,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { FIXTURE_LANGUAGES } from "../fakes/fixture-languages.js";
import { ROOT } from "./analysis-world.js";

const AT = RepositoryRoot.of(ROOT);

function world() {
  const fakes = createFakes();
  const ports: TestsDigestPorts = {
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

describe("TestsDigest.current", () => {
  it("returns null when the listing fails", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = null;

    expect(new TestsDigest(ports).current(AT, Repository.empty)).toBeNull();
    expect(fakes.repositoryFiles.calls).toEqual(["list"]);
  });

  it("prefers the scan's own hash over re-hashing a file", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");

    const digest = new TestsDigest(ports).current(
      AT,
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

    expect(new TestsDigest(ports).current(AT, Repository.empty)).toBe(
      fakes.digest.sha256(`${bmp}\th1\n${astral}\th2\n`),
    );
  });

  it("returns null when a scanner's answer fails", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "h");

    expect(new TestsDigest(ports).current(AT, Repository.empty)).not.toBeNull();

    fakes.testReports.reported = null;

    expect(new TestsDigest(ports).current(AT, Repository.empty)).toBeNull();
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

    expect(new TestsDigest(ports).current(AT, Repository.empty)).toBe(
      expected.digest,
    );
  });
});

describe("TestsDigest.hashOf", () => {
  it("takes a known hash over the disk and reads the disk otherwise", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py", "tests/c.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");
    fakes.source.hashes.set(`${ROOT}/tests/c.py`, "disk-c");

    const digest = new TestsDigest(ports).hashOf(
      AT,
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

    expect(new TestsDigest(ports).hashOf(AT, new Map())).toBe(
      fakes.digest.sha256("tests/b.py\tdisk-b\n"),
    );
    expect(fakes.source.calls).toContain("hashOf tests/a.py");
  });

  it("current gives the same digest through the repository and through the known map", () => {
    const { fakes, ports } = world();
    const hashes = { "tests/a.py": "scanned-a" };

    fakes.repositoryFiles.listed = ["tests/a.py", "tests/b.py"];
    fakes.source.hashes.set(`${ROOT}/tests/b.py`, "disk-b");

    expect(new TestsDigest(ports).current(AT, scannedAs(hashes))).toBe(
      new TestsDigest(ports).hashOf(AT, new Map(Object.entries(hashes))),
    );
    expect(
      new TestsDigest(ports).hashOf(AT, new Map(Object.entries(hashes))),
    ).toBe(fakes.digest.sha256("tests/a.py\tscanned-a\ntests/b.py\tdisk-b\n"));
  });
});

describe("TestsDigest.currentDigest", () => {
  it("gives_the_tests_digest_when_an_installed_language_publishes_test_files", () => {
    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.source.hashes.set(`${ROOT}/tests/a.py`, "disk-a");

    const digest = new TestsDigest(ports).currentDigest(AT);

    expect(digest).not.toBeNull();
    expect(digest).toBe(new TestsDigest(ports).hashOf(AT, new Map()));
  });

  it("is_null_without_listing_when_no_installed_language_publishes_test_files", () => {
    const published = world();

    published.fakes.repositoryFiles.listed = ["tests/a.py"];
    new TestsDigest(published.ports).currentDigest(AT);

    expect(published.fakes.repositoryFiles.calls).toEqual(["list"]);

    const { fakes, ports } = world();

    fakes.repositoryFiles.listed = ["tests/a.py"];
    fakes.languages.given = FIXTURE_LANGUAGES.map(
      ({ test_files: _, ...rule }) => rule,
    );

    expect(new TestsDigest(ports).currentDigest(AT)).toBeNull();
    expect(fakes.repositoryFiles.calls).toEqual([]);

    fakes.languages.given = [];

    expect(new TestsDigest(ports).currentDigest(AT)).toBeNull();
  });
});

describe("Utf8Key", () => {
  it("compares by UTF-8 bytes", () => {
    expect(
      Utf8Key.of("\u{ffff}").compareTo(Utf8Key.of("\u{10000}")),
    ).toBeLessThan(0);
    expect(Utf8Key.of("a").compareTo(Utf8Key.of("a"))).toBe(0);
    expect(Utf8Key.of("ab").compareTo(Utf8Key.of("a"))).toBeGreaterThan(0);
  });
});

describe("TestsDigest.freshnessFor", () => {
  it("judges freshness with one listing", () => {
    const { fakes, ports } = world();
    const judge = new TestsDigest(ports).freshnessFor(AT, Repository.empty);

    judge({ inputs: {} });

    expect(fakes.source.calls).toEqual([]);

    judge({ inputs: {}, tests: "t" });
    judge({ inputs: {}, tests: "t" });

    expect(
      fakes.repositoryFiles.calls.filter((call) => call === "list"),
    ).toHaveLength(1);
  });
});
