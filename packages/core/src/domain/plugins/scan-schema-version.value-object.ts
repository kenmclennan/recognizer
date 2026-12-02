export type ScanVersionVerdict = "current" | "older" | "newer" | "broken";

export type ScanSchemaJudgement = ScanVersionVerdict | "undeclared";

export class ScanSchemaVersion {
  constructor(
    readonly current: number,
    private readonly breaks: readonly number[],
  ) {}

  static of(facts: {
    readonly scanSchemaVersion: number;
    readonly scanBreakingVersions: readonly number[];
  }): ScanSchemaVersion {
    return new ScanSchemaVersion(
      facts.scanSchemaVersion,
      facts.scanBreakingVersions,
    );
  }

  judge(found: number): ScanVersionVerdict {
    if (found === this.current) {
      return "current";
    }

    if (found > this.current) {
      return "newer";
    }

    return this.breaksSince(found).length > 0 ? "broken" : "older";
  }

  refuses(found: number): boolean {
    return ["newer", "broken"].includes(this.judge(found));
  }

  judgeDeclared(declared: number | undefined): ScanSchemaJudgement {
    return declared === undefined ? "undeclared" : this.judge(declared);
  }

  firstBreakSince(found: number): number {
    return Math.min(...this.breaksSince(found));
  }

  private breaksSince(found: number): number[] {
    return this.breaks.filter((b) => found < b && b <= this.current);
  }
}
