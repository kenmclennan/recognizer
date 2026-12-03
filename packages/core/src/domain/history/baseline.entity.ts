import type { Finding } from "../analysis/finding.entity.js";
import { ImportText } from "../analysis/finding-text.value-object.js";
import type { FindingAcceptance } from "../analysis/sensor-result.value-object.js";
import type { Violation } from "../analysis/violation.entity.js";
import { InvalidRequest } from "../invalid-request.js";
import type {
  BaselineEntry,
  IdEntry,
  Identity,
} from "./baseline-entry.value-object.js";
import {
  type BaselineFlags,
  BaselineReport,
} from "./baseline-report.value-object.js";
import { BaselineSettlement } from "./baseline-settlement.value-object.js";
import { Candidate } from "./candidate.value-object.js";
import { Ranked } from "./ranked.value-object.js";
import { ViolationId } from "./violation-id.value-object.js";

export class Baseline {
  private constructor(
    readonly location: string,
    readonly present: boolean,
    readonly entries: readonly BaselineEntry[],
  ) {}

  static absent(location: string): Baseline {
    return new Baseline(location, false, []);
  }

  static stored(location: string, entries: readonly BaselineEntry[]): Baseline {
    return new Baseline(location, true, entries);
  }

  static isIdEntry(entry: BaselineEntry): entry is IdEntry {
    return "id" in entry;
  }

  static keyOf(entry: BaselineEntry): string {
    const identity = Baseline.isIdEntry(entry)
      ? ViolationId.of(entry.id).identity()
      : entry;

    return identity === null
      ? `\u0000id\u0000${(entry as IdEntry).id}`
      : `${identity.from}\u0000${identity.to}\u0000${identity.kind}`;
  }

  static keysOf(violation: Violation): string[] {
    return violation.dependencies.map((one) =>
      Baseline.keyOf({ from: violation.file, to: one.to, kind: one.kind }),
    );
  }

  static idOf(entry: BaselineEntry): string {
    return Baseline.isIdEntry(entry)
      ? entry.id
      : ViolationId.ofEdge(entry).value;
  }

  static modulesOf(entry: BaselineEntry): string[] {
    const identity = Baseline.isIdEntry(entry)
      ? ViolationId.of(entry.id).identity()
      : entry;

    return identity === null ? [] : [identity.from, identity.to];
  }

  static compareEntries(a: BaselineEntry, b: BaselineEntry): number {
    if (Baseline.isIdEntry(a) && Baseline.isIdEntry(b)) {
      return Baseline.compareText(a.id, b.id);
    }

    if (Baseline.isIdEntry(a)) {
      return 1;
    }

    if (Baseline.isIdEntry(b)) {
      return -1;
    }

    return Baseline.compareIdentities(a, b);
  }

  static compareIdentities(a: Identity, b: Identity): number {
    return (
      Baseline.compareText(a.from, b.from) ||
      Baseline.compareText(a.to, b.to) ||
      Baseline.compareText(a.kind, b.kind)
    );
  }

  private static compareText(a: string, b: string): number {
    if (a < b) {
      return -1;
    }

    return a > b ? 1 : 0;
  }

  keys(): Set<string> {
    return new Set(this.entries.map((entry) => Baseline.keyOf(entry)));
  }

  static accepting(accepted: ReadonlySet<string>): FindingAcceptance {
    return { narrow: (finding) => Baseline.narrowAmong(finding, accepted) };
  }

  acceptance(): FindingAcceptance {
    return Baseline.accepting(this.keys());
  }

  narrow(record: Finding): Finding | null {
    return Baseline.narrowAmong(record, this.keys());
  }

  initialisedWith(entries: readonly BaselineEntry[]): Baseline {
    if (this.present) {
      throw new InvalidRequest([`baseline already exists: ${this.location}`]);
    }

    return new Baseline(this.location, true, entries);
  }

  shrunkTo(entries: readonly BaselineEntry[]): Baseline {
    const kept = this.keys();
    const grown = entries.filter((entry) => !kept.has(Baseline.keyOf(entry)));

    if (grown.length > 0) {
      throw new InvalidRequest([
        `a baseline may only shrink: ${grown.map((entry) => Baseline.idOf(entry)).join(", ")}`,
      ]);
    }

    return new Baseline(this.location, this.present, entries);
  }

  settle(
    flags: BaselineFlags,
    candidates: readonly Candidate[],
    hiddenKeys: ReadonlySet<string> = new Set(),
  ): BaselineSettlement {
    const pending = BaselineReport.beforeSettling(this, flags);
    const first = Ranked.of(
      candidates,
      this.present ? this.entries : null,
    ).withoutFixedKeys(hiddenKeys);
    const report = pending.after(flags, first);

    if (flags.init) {
      const initialised = this.initialisedWith(
        Candidate.baselineOf(candidates),
      );

      return new BaselineSettlement(
        Ranked.of(candidates, initialised.entries),
        report,
        initialised,
      );
    }

    if (report.action === "shrunk") {
      return new BaselineSettlement(first, report, this.without(first.fixed));
    }

    return new BaselineSettlement(first, report, null);
  }

  without(fixed: readonly BaselineEntry[]): Baseline {
    const fixedKeys = new Set(fixed.map((entry) => Baseline.keyOf(entry)));

    return this.shrunkTo(
      this.entries.filter((entry) => !fixedKeys.has(Baseline.keyOf(entry))),
    );
  }

  private static narrowAmong(
    record: Finding,
    accepted: ReadonlySet<string>,
  ): Finding | null {
    const edges = record.dependencies ?? [];

    if (
      record.kind !== "rule-violation" ||
      edges.length === 0 ||
      edges.some((edge) => edge.kind === undefined)
    ) {
      return accepted.has(Baseline.keyOf(record)) ? null : record;
    }

    const kept = edges.filter(
      (edge) =>
        !accepted.has(
          Baseline.keyOf({
            from: edge.from,
            to: edge.to,
            kind: edge.kind as string,
          }),
        ),
    );

    if (kept.length === 0) {
      return null;
    }

    if (kept.length === edges.length) {
      return record;
    }

    return record.with({
      summary: kept
        .map((edge) =>
          new ImportText({
            to: edge.to,
            kind: edge.kind as string,
            lines: [...(edge.lines ?? [])],
          }).text(),
        )
        .join("; "),
      dependencies: kept,
    });
  }
}
