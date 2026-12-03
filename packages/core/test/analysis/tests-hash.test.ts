import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TestsDigest, Utf8Key } from "../../src/index.js";
import { FakeDigest } from "../fakes/fake-digest.js";

const DIGEST = new FakeDigest();

function digestOver(hashes: Record<string, string>): TestsDigest {
  return TestsDigest.over(
    { kind: "read", hashes: new Map(Object.entries(hashes)) },
    DIGEST,
  );
}

describe("TestsDigest.over", () => {
  it("sorts an astral path after a BMP one", () => {
    const bmp = "tests/\u{ffff}.py";
    const astral = "tests/\u{10000}.py";

    expect(digestOver({ [astral]: "h2", [bmp]: "h1" }).value()).toBe(
      DIGEST.sha256(`${bmp}\th1\n${astral}\th2\n`),
    );
  });

  it("combines a test report with the generic entries to the shared digest", () => {
    const expected = JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          "../../../../fixtures/sensors/tests-digest/expected.json",
        ),
        "utf8",
      ),
    ) as { digest: string; entries: Record<string, string> };

    expect(digestOver(expected.entries).value()).toBe(expected.digest);
  });

  it("an_unreadable_read_is_unreadable_and_never_a_digest_of_no_tests", () => {
    const digest = TestsDigest.over(
      { kind: "unreadable", reason: "the test report failed" },
      DIGEST,
    );

    expect(digest.isUnreadable()).toBe(true);
    expect(digest.value()).toBeNull();
    expect(digest.unreadableReason()).toBe("the test report failed");
    expect(digest.value()).not.toBe(digestOver({}).value());
  });
});

describe("TestsDigest kinds", () => {
  it("no_tests_is_neither_a_digest_nor_unreadable", () => {
    expect(TestsDigest.NONE.value()).toBeNull();
    expect(TestsDigest.NONE.isUnreadable()).toBe(false);
    expect(TestsDigest.NONE.notMeasuredReason()).toBeNull();
  });

  it("a_known_digest_carries_its_value", () => {
    expect(TestsDigest.of("t1").value()).toBe("t1");
    expect(TestsDigest.of("t1").notMeasuredReason()).toBeNull();
  });

  it("an_unreadable_digest_says_the_test_reports_could_not_be_read_and_why", () => {
    expect(
      TestsDigest.unreadable(
        "stub did not answer its tests report",
      ).notMeasuredReason(),
    ).toBe(
      "test reports could not be read: stub did not answer its tests report",
    );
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
