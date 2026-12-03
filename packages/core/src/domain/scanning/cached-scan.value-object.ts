import { InvalidRequest } from "../invalid-request.js";
import type { Repository } from "../repository.js";
import { type Gap, OutsideFix } from "../sensing/gap.value-object.js";

export class CorruptCache {
  readonly kind = "corrupt";

  constructor(
    readonly file: string,
    readonly message: string,
  ) {}

  line(): string {
    return `the cached scan ${this.file} could not be read: ${this.message}`;
  }

  fix(): string {
    return `remove ${this.file}, then scan again`;
  }

  gap(language: string): Gap {
    return {
      id: `scan-cache:corrupt:${language}`,
      line: this.line(),
      needs: [],
      fix: new OutsideFix(this.fix()),
    };
  }

  refusal(): InvalidRequest {
    return new InvalidRequest([`${this.line()}; ${this.fix()}`]);
  }
}

export type CachedScan =
  | { readonly kind: "absent" }
  | { readonly kind: "stale"; readonly version: number }
  | { readonly kind: "loaded"; readonly repository: Repository }
  | CorruptCache;
