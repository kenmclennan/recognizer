import type { DescribeProjection } from "../run/scan-event.event.js";

export class SpendLimit {
  private constructor(private readonly above: number | undefined) {}

  static of(above: number | undefined): SpendLimit {
    return new SpendLimit(above);
  }

  static none(): SpendLimit {
    return new SpendLimit(undefined);
  }

  needsConfirming(projection: DescribeProjection): boolean {
    return (
      this.above !== undefined &&
      projection.modules !== 0 &&
      (projection.cost_usd === null || projection.cost_usd > this.above)
    );
  }
}
