import type { Baseline } from "./baseline.entity.js";
import type { BaselineReport } from "./baseline-report.value-object.js";
import type { Ranked } from "./ranked.value-object.js";

export class BaselineSettlement {
  constructor(
    readonly result: Ranked,
    readonly report: BaselineReport,
    readonly changed: Baseline | null,
  ) {}
}
