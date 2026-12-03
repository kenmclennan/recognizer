import type { EdgeKey } from "../dependency.js";
import type { ViewStep } from "./view.entity.js";

export type Rename = { readonly from: string; readonly to: string };

export type MissingStep = {
  readonly step: number;
  readonly kind: ViewStep["kind"];
  readonly path: string;
  readonly renamedTo: string | null;
};

export type ViewStalenessReport = {
  readonly missing: MissingStep[];
  readonly changed: {
    readonly removed: EdgeKey[];
    readonly added: EdgeKey[];
  } | null;
  readonly newlyRelevant: string[] | null;
  readonly unavailable: string | null;
};

export class ViewStaleness {
  readonly missing: MissingStep[];
  readonly changed: ViewStalenessReport["changed"];
  readonly newlyRelevant: string[] | null;
  readonly unavailable: string | null;
  readonly stale: boolean;

  constructor(report: ViewStalenessReport) {
    this.missing = report.missing;
    this.changed = report.changed;
    this.newlyRelevant = report.newlyRelevant;
    this.unavailable = report.unavailable;
    this.stale =
      report.missing.length > 0 ||
      report.unavailable !== null ||
      (report.changed?.removed.length ?? 0) > 0 ||
      (report.changed?.added.length ?? 0) > 0 ||
      (report.newlyRelevant?.length ?? 0) > 0;
  }
}
