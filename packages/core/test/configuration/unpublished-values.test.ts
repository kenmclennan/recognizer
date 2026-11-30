import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { unpublishedSuiteKeys, unpublishedValues } from "../../src/index.js";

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
      unpublishedValues(
        { tests: [suite("web", "typescript", "lcov", "jest")] },
        KEYS,
      ),
    ).toEqual([]);
  });

  it("gives one message per refused value when none is published", () => {
    const messages = unpublishedValues(
      { tests: [suite("odd", "zig", "tap", "mocha")] },
      KEYS,
    );

    expect(messages).toEqual([
      "config/tests/0/language zig is not allowed; allowed values: python, typescript (suite odd)",
      "config/tests/0/runner mocha is not allowed; allowed values: vitest, jest (suite odd)",
      "config/tests/0/coverage/format tap is not allowed; allowed values: lcov, jacoco (suite odd)",
    ]);
  });

  it("names only the bad suite and value in a mixed document", () => {
    const messages = unpublishedValues(
      {
        tests: [
          suite("good", "python", "lcov"),
          suite("bad", "python", "tap"),
          suite("fine", "typescript", "jacoco", "vitest"),
        ],
      },
      KEYS,
    );

    expect(messages).toEqual([
      "config/tests/1/coverage/format tap is not allowed; allowed values: lcov, jacoco (suite bad)",
    ]);
  });

  it("checks nothing for a key no sensor publishes", () => {
    expect(
      unpublishedValues({ tests: [suite("odd", "zig", "tap", "mocha")] }, []),
    ).toEqual([]);
    expect(
      unpublishedValues(
        { tests: [suite("odd", "zig", "tap")] },
        KEYS.filter((one) => one.key.endsWith("language")),
      ),
    ).toHaveLength(1);
  });

  it("ignores a document with no tests", () => {
    expect(unpublishedValues({}, KEYS)).toEqual([]);
    expect(unpublishedValues(null, KEYS)).toEqual([]);
  });

  it("checks a published enum field the code never named", () => {
    const keys = [...KEYS, { key: "tests.<name>.shard", values: ["a", "b"] }];

    const messages = unpublishedValues(
      { tests: [{ name: "x", shard: "c" }] },
      keys,
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^config\/tests\/0\/shard c is not allowed/);
  });

  it("lists only the refused of several fields", () => {
    const keys = [...KEYS, { key: "tests.<name>.shard", values: ["a", "b"] }];

    expect(
      unpublishedValues(
        {
          tests: [
            { name: "x", language: "python", runner: "mocha", shard: "c" },
          ],
        },
        keys,
      ).map((message) => message.split(" ")[0]),
    ).toEqual(["config/tests/0/runner", "config/tests/0/shard"]);
    expect(
      unpublishedValues(
        { tests: [{ name: "x", language: "python", shard: "a" }] },
        keys,
      ),
    ).toEqual([]);
    expect(unpublishedValues({ tests: [{ name: "x" }] }, keys)).toEqual([]);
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

    const messages = unpublishedValues(
      { tests: [{ name: "x", language: "cobol" }] },
      keys.keys,
    );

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
      unpublishedSuiteKeys({ tests: [{ ...base, coverage }] }, keys),
    ).toEqual([]);
  });

  it("names a key no plugin publishes, and its suite", () => {
    expect(
      unpublishedSuiteKeys(
        { tests: [{ ...base, coverage, timeout: 60 }] },
        keys,
      ),
    ).toEqual([
      "config/tests/0/timeout is not a key any registered plugin publishes (suite api)",
    ]);
  });

  it("surfaces only the unpublished leaf when others are covered", () => {
    expect(
      unpublishedSuiteKeys(
        { tests: [{ ...base, coverage: { ...coverage, extra: 1 } }] },
        keys,
      ),
    ).toEqual([
      "config/tests/0/coverage/extra is not a key any registered plugin publishes (suite api)",
    ]);
  });

  it("leaves the user's env variable names alone", () => {
    expect(
      unpublishedSuiteKeys(
        { tests: [{ ...base, coverage, env: { X: "1" } }] },
        keys,
      ),
    ).toEqual([]);
  });

  it("checks nothing when no plugin publishes a suite key", () => {
    const document = { tests: [{ ...base, timeout: 60 }] };

    expect(unpublishedSuiteKeys(document, [])).toEqual([]);
    expect(
      unpublishedSuiteKeys(document, [{ key: "sensors.crap.threshold" }]),
    ).toEqual([]);
  });

  it("ignores a document with no tests", () => {
    expect(unpublishedSuiteKeys({}, keys)).toEqual([]);
    expect(unpublishedSuiteKeys(null, keys)).toEqual([]);
  });
});
