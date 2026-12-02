import { readFileSync } from "node:fs";

export const EXCLUSIONS_MARKER = "# Permanent exclusions";

export type Exclusion = {
  prefix: string;
  reason: string;
};

export type Baseline = {
  entries: string[];
  exclusions: Exclusion[];
};

export type Comparison = {
  unlisted: string[];
  stale: string[];
};

export function parseBaseline(text: string): Baseline {
  const lines = text.split("\n").map((line) => line.trim());
  const marker = lines.indexOf(EXCLUSIONS_MARKER);
  const before = marker === -1 ? lines : lines.slice(0, marker);
  const after = marker === -1 ? [] : lines.slice(marker + 1);
  const meaningful = (line: string) => line !== "" && !line.startsWith("#");

  return {
    entries: before.filter(meaningful),
    exclusions: after.filter(meaningful).map((line) => {
      const bar = line.indexOf("|");

      return bar === -1
        ? { prefix: line, reason: "" }
        : { prefix: line.slice(0, bar), reason: line.slice(bar + 1) };
    }),
  };
}

export function readBaseline(path: string): Baseline {
  return parseBaseline(readFileSync(path, "utf8"));
}

function counts(lines: string[]): Map<string, number> {
  const tally = new Map<string, number>();

  for (const line of lines) {
    tally.set(line, (tally.get(line) ?? 0) + 1);
  }

  return tally;
}

function excess(more: Map<string, number>, less: Map<string, number>) {
  return [...more].flatMap(([line, count]) =>
    Array.from(
      { length: Math.max(0, count - (less.get(line) ?? 0)) },
      () => line,
    ),
  );
}

export function compareWithBaseline(
  violations: string[],
  baseline: Baseline,
): Comparison {
  const kept = violations.filter(
    (line) =>
      !baseline.exclusions.some((exclusion) =>
        line.startsWith(exclusion.prefix),
      ),
  );
  const found = counts(kept);
  const listed = counts(baseline.entries);

  return {
    unlisted: excess(found, listed),
    stale: excess(listed, found),
  };
}
