import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  entryCount,
  grownBaselines,
} from "./architecture-baselines-shrink.mjs";

const PATH = "packages/core/test/architecture/forbidden-names-baseline.txt";
const A = "packages/core/src/domain/a.ts: JSON.parse";
const B = "packages/core/src/domain/b.ts: Date.now";
const C = "packages/core/src/domain/c.ts: new Date";

function text(...lines) {
  return `${lines.join("\n")}\n`;
}

describe("architecture baselines only shrink", () => {
  it("fails a baseline with more entries than at the base, naming it and both counts", () => {
    expect(
      grownBaselines([{ path: PATH, base: text(A, B), head: text(A, B, C) }]),
    ).toEqual([`${PATH} grew from 2 to 3 entries`]);
  });

  it("passes a baseline with as many or fewer entries", () => {
    expect(
      grownBaselines([
        { path: PATH, base: text(A, B), head: text(A, C) },
        { path: PATH, base: text(A, B), head: text(A) },
      ]),
    ).toEqual([]);
  });

  it("passes a baseline absent at the base", () => {
    expect(
      grownBaselines([{ path: PATH, base: undefined, head: text(A, B, C) }]),
    ).toEqual([]);
  });

  it("does not count comments, blank lines or permanent exclusions", () => {
    const head = text(
      "# a comment",
      A,
      "",
      B,
      "# Permanent exclusions",
      "# violation prefix|reason",
      "packages/core/src/domain/c.ts:|the home of the clock",
    );

    expect(entryCount(head)).toBe(2);
    expect(grownBaselines([{ path: PATH, base: text(A, B), head }])).toEqual(
      [],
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
