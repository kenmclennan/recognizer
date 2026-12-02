import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SuiteSettings } from "../../src/index.js";

const KEYS = [
  { key: "tests.<name>.language", values: ["python", "typescript"] },
  { key: "tests.<name>.runner", values: ["vitest", "jest"] },
  { key: "tests.<name>.coverage.format", values: ["lcov", "jacoco"] },
];

function suite(
  name: string,
  language: string,
  format: string,
  runner?: string,
) {
  return {
    name,
    language,
    directory: ".",
    command: "x",
    coverage: { path: "c", format },
    ...(runner === undefined ? {} : { runner }),
  };
}

describe("unpublishedValues", () => {
  it("gives no message when every value is published", () => {
    expect(
      SuiteSettings.of(KEYS).unpublishedValues({
        tests: [suite("web", "typescript", "lcov", "jest")],
      }),
    ).toEqual([]);
  });

  it("gives one message per refused value when none is published", () => {
    const messages = SuiteSettings.of(KEYS).unpublishedValues({
      tests: [suite("odd", "zig", "tap", "mocha")],
    });

    expect(messages).toEqual([
      "config/tests/0/language zig is not allowed; allowed values: python, typescript (suite odd)",
      "config/tests/0/runner mocha is not allowed; allowed values: vitest, jest (suite odd)",
      "config/tests/0/coverage/format tap is not allowed; allowed values: lcov, jacoco (suite odd)",
    ]);
  });

  it("names only the bad suite and value in a mixed document", () => {
    const messages = SuiteSettings.of(KEYS).unpublishedValues({
      tests: [
        suite("good", "python", "lcov"),
        suite("bad", "python", "tap"),
        suite("fine", "typescript", "jacoco", "vitest"),
      ],
    });

    expect(messages).toEqual([
      "config/tests/1/coverage/format tap is not allowed; allowed values: lcov, jacoco (suite bad)",
    ]);
  });

  it("checks nothing for a key no sensor publishes", () => {
    expect(
      SuiteSettings.of([]).unpublishedValues({
        tests: [suite("odd", "zig", "tap", "mocha")],
      }),
    ).toEqual([]);
    expect(
      SuiteSettings.of(
        KEYS.filter((one) => one.key.endsWith("language")),
      ).unpublishedValues({ tests: [suite("odd", "zig", "tap")] }),
    ).toHaveLength(1);
  });

  it("ignores a document with no tests", () => {
    expect(SuiteSettings.of(KEYS).unpublishedValues({})).toEqual([]);
    expect(SuiteSettings.of(KEYS).unpublishedValues(null)).toEqual([]);
  });

  it("checks a published enum field the code never named", () => {
    const keys = [...KEYS, { key: "tests.<name>.shard", values: ["a", "b"] }];

    const messages = SuiteSettings.of(keys).unpublishedValues({
      tests: [{ name: "x", shard: "c" }],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^config\/tests\/0\/shard c is not allowed/);
  });

  it("lists only the refused of several fields", () => {
    const keys = [...KEYS, { key: "tests.<name>.shard", values: ["a", "b"] }];

    expect(
      SuiteSettings.of(keys)
        .unpublishedValues({
          tests: [
            { name: "x", language: "python", runner: "mocha", shard: "c" },
          ],
        })
        .map((message) => message.split(" ")[0]),
    ).toEqual(["config/tests/0/runner", "config/tests/0/shard"]);
    expect(
      SuiteSettings.of(keys).unpublishedValues({
        tests: [{ name: "x", language: "python", shard: "a" }],
      }),
    ).toEqual([]);
    expect(
      SuiteSettings.of(keys).unpublishedValues({ tests: [{ name: "x" }] }),
    ).toEqual([]);
  });

  it("refuses a language the committed keys do not publish", () => {
    const keys = JSON.parse(
      readFileSync(
        join(
          dirname(fileURLToPath(import.meta.url)),
          "..",
          "..",
          "..",
          "..",
          "fixtures",
          "sensors",
          "config-keys.json",
        ),
        "utf8",
      ),
    );

    const messages = SuiteSettings.of(keys.keys).unpublishedValues({
      tests: [{ name: "x", language: "cobol" }],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^config\/tests\/0\/language cobol/);
  });
});

describe("unpublishedSuiteKeys", () => {
  const keys = [
    { key: "tests.<name>.coverage.path" },
    { key: "tests.<name>.coverage.format" },
  ];

  const base = {
    name: "api",
    language: "python",
    directory: ".",
    command: "x",
  };
  const coverage = { path: "c", format: "lcov" };

  it("gives no message for a suite holding only published keys", () => {
    expect(
      SuiteSettings.of(keys).unpublishedKeys({
        tests: [{ ...base, coverage }],
      }),
    ).toEqual([]);
  });

  it("names a key no plugin publishes, and its suite", () => {
    expect(
      SuiteSettings.of(keys).unpublishedKeys({
        tests: [{ ...base, coverage, timeout: 60 }],
      }),
    ).toEqual([
      "config/tests/0/timeout is not a key any registered plugin publishes (suite api)",
    ]);
  });

  it("surfaces only the unpublished leaf when others are covered", () => {
    expect(
      SuiteSettings.of(keys).unpublishedKeys({
        tests: [{ ...base, coverage: { ...coverage, extra: 1 } }],
      }),
    ).toEqual([
      "config/tests/0/coverage/extra is not a key any registered plugin publishes (suite api)",
    ]);
  });

  it("leaves the user's env variable names alone", () => {
    expect(
      SuiteSettings.of(keys).unpublishedKeys({
        tests: [{ ...base, coverage, env: { X: "1" } }],
      }),
    ).toEqual([]);
  });

  it("checks nothing when no plugin publishes a suite key", () => {
    const document = { tests: [{ ...base, timeout: 60 }] };

    expect(SuiteSettings.of([]).unpublishedKeys(document)).toEqual([]);
    expect(
      SuiteSettings.of([{ key: "sensors.crap.threshold" }]).unpublishedKeys(
        document,
      ),
    ).toEqual([]);
  });

  it("ignores a document with no tests", () => {
    expect(SuiteSettings.of(keys).unpublishedKeys({})).toEqual([]);
    expect(SuiteSettings.of(keys).unpublishedKeys(null)).toEqual([]);
  });
});
