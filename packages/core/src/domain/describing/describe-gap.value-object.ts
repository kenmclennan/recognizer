import type { LineKind } from "../run/scan-plan.value-object.js";

export class DescribeGap {
  private constructor(
    readonly stale: readonly string[],
    readonly described: number,
  ) {}

  static of(
    kindOf: (id: string) => LineKind,
    modules: readonly string[],
  ): DescribeGap {
    const stale: string[] = [];
    let described = 0;

    for (const id of modules) {
      const kind = kindOf(id);

      if (kind === "current" || kind === "out-of-date") {
        described += 1;
      }

      if (kind === "out-of-date" || kind === "missing") {
        stale.push(id);
      }
    }

    return new DescribeGap(stale, described);
  }
}
