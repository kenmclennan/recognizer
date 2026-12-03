import { readFileSync } from "node:fs";

export type Exclusion = {
  prefix: string;
  reason: string;
};

export type Comparison = {
  unlisted: string[];
  stale: string[];
};

export class Baseline {
  static readonly EXCLUSIONS_MARKER = "# Permanent exclusions";

  constructor(
    readonly entries: string[],
    readonly exclusions: Exclusion[],
  ) {}

  static parse(text: string): Baseline {
    const lines = text.split("\n").map((line) => line.trim());
    const marker = lines.indexOf(Baseline.EXCLUSIONS_MARKER);
    const before = marker === -1 ? lines : lines.slice(0, marker);
    const after = marker === -1 ? [] : lines.slice(marker + 1);
    const meaningful = (line: string) => line !== "" && !line.startsWith("#");

    return new Baseline(
      before.filter(meaningful),
      after.filter(meaningful).map((line) => Baseline.exclusionOf(line)),
    );
  }

  static read(path: string): Baseline {
    return Baseline.parse(readFileSync(path, "utf8"));
  }

  private static exclusionOf(line: string): Exclusion {
    const bar = line.indexOf("|");
    const reason = bar === -1 ? "" : line.slice(bar + 1).trim();

    if (reason === "") {
      throw new Error(
        `a permanent exclusion must carry a '|reason', or be an entry above the marker: ${line}`,
      );
    }

    return { prefix: line.slice(0, bar), reason };
  }

  compare(violations: string[]): Comparison {
    const kept = violations.filter(
      (line) => !this.exclusions.some(({ prefix }) => line.startsWith(prefix)),
    );
    const found = this.counts(kept);
    const listed = this.counts(this.entries);
    const unmatched = this.exclusions
      .filter(
        ({ prefix }) => !violations.some((line) => line.startsWith(prefix)),
      )
      .map(({ prefix, reason }) => `${prefix}|${reason}`);

    return {
      unlisted: this.excess(found, listed),
      stale: [...this.excess(listed, found), ...unmatched],
    };
  }

  private counts(lines: string[]): Map<string, number> {
    const tally = new Map<string, number>();

    for (const line of lines) {
      tally.set(line, (tally.get(line) ?? 0) + 1);
    }

    return tally;
  }

  private excess(
    more: Map<string, number>,
    less: Map<string, number>,
  ): string[] {
    return [...more].flatMap(([line, count]) =>
      Array.from(
        { length: Math.max(0, count - (less.get(line) ?? 0)) },
        () => line,
      ),
    );
  }
}
