import type { BaselineFlags } from "../history/baseline-report.value-object.js";
import { InvalidRequest } from "../invalid-request.js";

export class CheckFlags {
  constructor(
    private readonly flags: BaselineFlags,
    private readonly policyGiven: boolean,
  ) {}

  refuseBad(): void {
    const { flags } = this;

    if (
      !this.policyGiven &&
      (flags.baseline !== undefined || flags.update || flags.init)
    ) {
      throw new InvalidRequest([
        "--baseline, --update-baseline and --init-baseline need --policy",
      ]);
    }

    if (flags.update && flags.init) {
      throw new InvalidRequest([
        "--update-baseline and --init-baseline cannot be used together",
      ]);
    }
  }

  refuseBadFor(named: readonly string[]): void {
    this.refuseBad();

    if (named.length > 0 && (this.flags.update || this.flags.init)) {
      throw new InvalidRequest([
        "--update-baseline and --init-baseline check the whole repository and take no file",
      ]);
    }
  }
}
