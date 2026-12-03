import { InvalidRequest } from "../invalid-request.js";

export interface Responsibility {
  readonly line: string;
  readonly sourceHash: string;
  readonly describer: readonly string[];
  readonly version: string;
}

export type LineStatusReason = "source" | "describer" | "version";

export type LineStatus =
  | { readonly status: "missing" }
  | { readonly status: "current" }
  | {
      readonly status: "out-of-date";
      readonly reasons: readonly LineStatusReason[];
    };

export class InvalidResponsibility extends InvalidRequest {}
