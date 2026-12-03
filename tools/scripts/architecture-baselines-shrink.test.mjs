import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  addedEntries,
  baselinePaths,
  binSources,
  compositionRootsBeside,
  entryCount,
  grownBaselines,
} from "./architecture-baselines-shrink.mjs";

const PATH = "packages/core/test/architecture/forbidden-names-baseline.txt";
const A = "packages/core/src/domain/a.ts: JSON.parse";
const B = "packages/core/src/domain/b.ts: Date.now";
const C = "packages/core/src/domain/c.ts: new Date";
const D = "packages/core/src/domain/d.ts: Math.random";
const E = "packages/core/src/application/e.ts: JSON.parse";

function text(...lines) {
  return `${lines.join("\n")}\n`;
}

describe("architecture baselines only shrink", () => {
  it("fails a baseline with more entries than at the base, naming it, both counts and the added entry", () => {
    expect(
      grownBaselines([{ path: PATH, base: text(A, B), head: text(A, B, C) }]),
    ).toEqual([
      `${PATH} grew from 2 to 3 entries`,
      `${PATH} adds an entry absent at the base: ${C}`,
    ]);
  });

  it("passes a baseline with the same or fewer entries", () => {
    expect(
      grownBaselines([
        { path: PATH, base: text(A, B), head: text(B, A) },
        { path: PATH, base: text(A, B), head: text(A) },
      ]),
    ).toEqual([]);
  });

  it("fails a baseline that loses three entries and gains one, naming only the one", () => {
    expect(
      grownBaselines([
        { path: PATH, base: text(A, B, C, D), head: text(D, E) },
      ]),
    ).toEqual([`${PATH} adds an entry absent at the base: ${E}`]);
  });

  it("fails a moved entry, since debt is fixed where it moves", () => {
    const moved = "packages/core/src/application/analysis/a.ts: JSON.parse";

    expect(
      grownBaselines([{ path: PATH, base: text(A, B), head: text(moved, B) }]),
    ).toEqual([`${PATH} adds an entry absent at the base: ${moved}`]);
  });

  it("names each extra copy of an entry that already repeats at the base", () => {
    expect(addedEntries(text(A, A, B), text(A, A, A, A))).toEqual([A, A]);
  });

  it("passes a baseline absent at the base", () => {
    expect(
      grownBaselines([{ path: PATH, base: undefined, head: text(A, B, C) }]),
    ).toEqual([]);
  });

  it("counts permanent exclusions with the entries and does not count comments or blank lines", () => {
    const exclusion = "packages/core/src/domain/c.ts:|the home of the clock";
    const head = text(
      "# a comment",
      A,
      "",
      B,
      "# Permanent exclusions",
      "# violation prefix|reason",
      exclusion,
    );

    expect(entryCount(head)).toBe(3);
    expect(grownBaselines([{ path: PATH, base: text(A, B), head }])).toEqual([
      `${PATH} grew from 2 to 3 entries`,
      `${PATH} adds an entry absent at the base: ${exclusion}`,
    ]);
  });

  it("passes an added permanent exclusion for a composition root beside a declared bin entry point", () => {
    const roots = compositionRootsBeside(
      binSources([
        {
          directory: "packages/sensor-structure",
          bin: { "recognizer-sense-structure": "dist/bin.js" },
        },
      ]),
    );
    const base = text(A, "# Permanent exclusions", "# violation prefix|reason");
    const head = text(
      A,
      "# Permanent exclusions",
      "# violation prefix|reason",
      "packages/sensor-structure/src/composition-root.ts:|the sensor's composition root",
    );

    expect(roots).toEqual([
      "packages/sensor-structure/src/composition-root.ts",
    ]);
    expect(grownBaselines([{ path: PATH, base, head }], roots)).toEqual([]);
  });

  it("fails an added permanent exclusion for a composition root no bin entry point sits beside, one without a reason, or one above the marker", () => {
    const roots = ["packages/sensor-structure/src/composition-root.ts"];
    const base = text(A, "# Permanent exclusions");
    const elsewhere = "packages/core/src/composition-root.ts:|core's root";
    const bare = "packages/sensor-structure/src/composition-root.ts:|";
    const above =
      "packages/sensor-structure/src/composition-root.ts:|above the marker";

    expect(
      grownBaselines(
        [
          {
            path: PATH,
            base,
            head: text(A, "# Permanent exclusions", elsewhere),
          },
          { path: PATH, base, head: text(A, "# Permanent exclusions", bare) },
          { path: PATH, base, head: text(A, above, "# Permanent exclusions") },
        ],
        roots,
      ),
    ).toEqual([
      `${PATH} grew from 1 to 2 entries`,
      `${PATH} adds an entry absent at the base: ${elsewhere}`,
      `${PATH} grew from 1 to 2 entries`,
      `${PATH} adds an entry absent at the base: ${bare}`,
      `${PATH} grew from 1 to 2 entries`,
      `${PATH} adds an entry absent at the base: ${above}`,
    ]);
  });

  it("finds the source of each declared bin entry point, in its own source folder", () => {
    expect(
      binSources([
        { directory: "packages/cli", bin: { recognizer: "dist/bin.js" } },
        { directory: "packages/tool", bin: "./dist/cli/main.js" },
        { directory: "packages/core", bin: undefined },
      ]),
    ).toEqual(["packages/cli/src/bin.ts", "packages/tool/src/cli/main.ts"]);
  });

  it("passes a line moved from the permanent exclusions to the entries", () => {
    const base = text(A, "# Permanent exclusions", B);
    const head = text(A, B, "# Permanent exclusions");

    expect(grownBaselines([{ path: PATH, base, head }])).toEqual([]);
  });

  it("counts a per-file count line as that many entries, so a base in that format compares with one entry per line", () => {
    const base = text("src/a.ts: 2", "src/b.ts: 1");
    const head = text("src/a.ts", "src/a.ts", "src/b.ts");

    expect(entryCount(base)).toBe(3);
    expect(grownBaselines([{ path: PATH, base, head }])).toEqual([]);
    expect(
      grownBaselines([{ path: PATH, base, head: text(head, "src/c.ts") }]),
    ).toEqual([
      `${PATH} grew from 3 to 4 entries`,
      `${PATH} adds an entry absent at the base: src/c.ts`,
    ]);
  });

  it("covers every ratchet baseline in the repository", () => {
    expect(baselinePaths()).toEqual(
      expect.arrayContaining([
        "packages/app/test/unit/behaviour-wiring-baseline.txt",
        "packages/app/test/unit/no-child-process-baseline.txt",
        "packages/app/test/unit/no-wall-clock-wait-baseline.txt",
        "packages/cli/test/behaviour-wiring-baseline.txt",
        "packages/cli/test/no-child-process-baseline.txt",
        "packages/cli/test/no-wall-clock-wait-baseline.txt",
        "packages/cli/test/path-boundary-baseline.txt",
        "packages/core/test/architecture/forbidden-names-baseline.txt",
        "packages/core/test/fake-contracts-baseline.txt",
        "packages/core/test/no-plugin-short-names-baseline.txt",
        "packages/core/test/no-wall-clock-wait-baseline.txt",
      ]),
    );
  });

  it("check.yml runs it on pull requests", () => {
    const workflow = parse(
      readFileSync(
        fileURLToPath(
          new URL("../../.github/workflows/check.yml", import.meta.url),
        ),
        "utf8",
      ),
    );
    const steps = workflow.jobs.test.steps.filter((step) =>
      String(step.run ?? "").includes(
        "tools/scripts/architecture-baselines-shrink.mjs",
      ),
    );

    expect(steps).toHaveLength(1);
    expect(steps[0].if).toContain("github.event_name == 'pull_request'");
  });
});
