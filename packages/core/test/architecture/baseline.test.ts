import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Baseline } from "./baseline.js";
import { REPOSITORY } from "./fixture-tree.js";
import { SCANNED_ROOTS, SENSOR_STRUCTURE } from "./source-tree.js";

const A = "packages/core/src/domain/a.ts: JSON.parse";
const B = "packages/core/src/domain/b.ts: Date.now";

describe("an architecture baseline", () => {
  it("an unlisted violation is reported", () => {
    expect(new Baseline([A], []).compare([A, B])).toEqual({
      unlisted: [B],
      stale: [],
    });
  });

  it("a violation found more often than listed is reported", () => {
    expect(new Baseline([A], []).compare([A, A])).toEqual({
      unlisted: [A],
      stale: [],
    });
  });

  it("a listed violation found less often is stale", () => {
    expect(new Baseline([A, A, B], []).compare([A])).toEqual({
      unlisted: [],
      stale: [A, B],
    });
  });

  it("a permanent exclusion hides matching violations and is not an entry", () => {
    const baseline = Baseline.parse(
      [
        A,
        "# Permanent exclusions",
        "# violation prefix|reason",
        "packages/core/src/domain/b.ts:|the home of the clock",
        "",
      ].join("\n"),
    );

    expect(baseline.entries).toEqual([A]);
    expect(baseline.compare([A, B, B])).toEqual({
      unlisted: [],
      stale: [],
    });
  });

  it("a permanent exclusion that matches no violation is stale", () => {
    const baseline = Baseline.parse(
      [
        "# Permanent exclusions",
        "packages/core/src/domain/b.ts:|the home of the clock",
        "packages/cli/src/bin.ts:|the CLI's bin entry point",
      ].join("\n"),
    );

    expect(baseline.compare([B])).toEqual({
      unlisted: [],
      stale: ["packages/cli/src/bin.ts:|the CLI's bin entry point"],
    });
  });

  it.each([A, `${A}|`, `${A}|   `])(
    "refuses a permanent exclusion without a reason: %s",
    (line) => {
      expect(() =>
        Baseline.parse(["# Permanent exclusions", line].join("\n")),
      ).toThrow(`a permanent exclusion must carry a '|reason'`);
    },
  );

  it("reads entries before the exclusions marker and prefix|reason after it", () => {
    expect(
      Baseline.parse(
        [
          "# a comment",
          A,
          "",
          A,
          B,
          "# Permanent exclusions",
          "# violation prefix|reason",
          "packages/cli/src/bin.ts:|the CLI's bin entry point",
          "",
          "packages/app/src/main.ts: new X|the app's composition root",
        ].join("\n"),
      ),
    ).toEqual({
      entries: [A, A, B],
      exclusions: [
        {
          prefix: "packages/cli/src/bin.ts:",
          reason: "the CLI's bin entry point",
        },
        {
          prefix: "packages/app/src/main.ts: new X",
          reason: "the app's composition root",
        },
      ],
    });
  });

  it("the scanned source roots all exist in the real tree", () => {
    expect(SCANNED_ROOTS).toHaveLength(4);

    for (const root of [...SCANNED_ROOTS, SENSOR_STRUCTURE]) {
      expect(statSync(join(REPOSITORY, root)).isDirectory()).toBe(true);
    }
  });
});
