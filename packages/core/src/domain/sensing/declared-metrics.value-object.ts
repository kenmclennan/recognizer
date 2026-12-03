import type { DeclaredMetric } from "../analysis/reported-overlay.value-object.js";

export class DeclaredMetrics {
  constructor(private readonly metrics: readonly unknown[] | undefined) {}

  list(): DeclaredMetric[] {
    return (this.metrics ?? []).map((one) => {
      const { name, type, granularity, bad } = one as DeclaredMetric;

      return { name, type, granularity, bad };
    });
  }
}
