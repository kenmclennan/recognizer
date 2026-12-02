export type StaleReasonFields =
  | { readonly kind: "merged"; readonly head: string; readonly base: string }
  | { readonly kind: "head-missing"; readonly head: string }
  | {
      readonly kind: "pick-unresolved";
      readonly step: number;
      readonly path: string;
    };

export interface ChangeFacts {
  readonly headCommit: string | null;
  readonly baseCommit: string | null;
  readonly merged: boolean;
}

export class StaleReason {
  declare readonly kind: StaleReasonFields["kind"];
  declare readonly head?: string;
  declare readonly base?: string;
  declare readonly step?: number;
  declare readonly path?: string;

  private constructor(fields: StaleReasonFields) {
    Object.assign(this, fields);
  }

  static of(fields: StaleReasonFields): StaleReason {
    return new StaleReason(fields);
  }

  text(): string {
    switch (this.kind) {
      case "merged":
        return `head ${this.head} is merged into ${this.base}`;
      case "head-missing":
        return `head ${this.head} is not in the repository`;
      case "pick-unresolved":
        return `step ${this.step} ${this.path} no longer resolves`;
    }
  }
}
