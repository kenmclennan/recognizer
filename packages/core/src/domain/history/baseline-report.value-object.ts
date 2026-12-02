import { InvalidRequest } from "../invalid-request.js";
import type { Baseline } from "./baseline.entity.js";
import type { Ranked } from "./ranked.value-object.js";

export type BaselineAction = "none" | "initialised" | "shrunk";

export interface BaselineFlags {
  readonly baseline: string | undefined;
  readonly update: boolean;
  readonly init: boolean;
}

export class BaselineReport {
  readonly path: string;
  readonly present: boolean;
  readonly action: BaselineAction;

  constructor(location: string, present: boolean, action: BaselineAction) {
    this.path = location;
    this.present = present;
    this.action = action;
  }

  static beforeSettling(
    baseline: Baseline,
    flags: BaselineFlags,
  ): BaselineReport {
    if (flags.init && baseline.present) {
      throw new InvalidRequest([
        `baseline already exists: ${baseline.location}`,
      ]);
    }

    if (flags.update && !baseline.present) {
      throw new InvalidRequest([
        `baseline does not exist: ${baseline.location}`,
      ]);
    }

    return new BaselineReport(baseline.location, baseline.present, "none");
  }

  after(flags: BaselineFlags, ranked: Ranked): BaselineReport {
    if (flags.init) {
      return new BaselineReport(this.path, this.present, "initialised");
    }

    if (flags.update && ranked.shrinks()) {
      return new BaselineReport(this.path, this.present, "shrunk");
    }

    return new BaselineReport(this.path, this.present, "none");
  }
}
