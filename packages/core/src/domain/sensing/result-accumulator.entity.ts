import type { SettleEnding } from "../analysis/findings.repository.js";
import { MetricRule } from "../analysis/overlay-rules.specification.js";
import type {
  AccumulatedOverlay,
  DeclaredMetric,
} from "../analysis/reported-overlay.value-object.js";
import { InvalidEntity } from "../invalid-entity.js";
import type { PluginEvent } from "../plugins/plugin-event.event.js";
import type { RunScope } from "../shared/run-scope.value-object.js";

export type ReportedFinding = Record<string, unknown> & { readonly id: string };

export interface AccumulatedDocument {
  readonly findings_version: 2;
  readonly sensor: { readonly name: string; readonly version: string };
  readonly commit: string;
  readonly modified: boolean;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly findings: readonly ReportedFinding[];
  readonly [fact: string]: unknown;
}

export interface ResultAccumulatorInput {
  readonly name: string;
  readonly version: string;
  readonly metrics: readonly DeclaredMetric[];
  readonly commit: string;
  readonly scope: RunScope;
}

type Facts = Record<string, unknown> & {
  modified: boolean;
  settings: Record<string, unknown>;
};

type Accepted =
  | { kind: "start"; total: number }
  | { kind: "progress"; done: number; total: number }
  | { kind: "result" }
  | { kind: "settled"; facts: Facts };

export interface Accumulated {
  readonly document: AccumulatedDocument;
  readonly overlay: AccumulatedOverlay | null;
}

export interface TailFallback {
  readonly modified: boolean;
}

export interface AccumulatorEnding {
  readonly complete: boolean;
  readonly ending: SettleEnding;
  readonly reason: string | null;
}

const FACT_KEYS = [
  "inputs",
  "tests",
  "counts",
  "stopped",
  "partial",
  "excluded",
  "unowned",
  "unmeasured_parts",
  "suites",
  "work",
] as const;

export class ResultAccumulator {
  private readonly findings = new Map<string, ReportedFinding>();
  private readonly overlay = new Map<string, Map<string, number | boolean>>();
  private readonly accepted: Accepted[] = [];
  private readonly refusals: string[] = [];

  constructor(private readonly input: ResultAccumulatorInput) {}

  take(event: PluginEvent): void {
    if (event.event === "start") {
      this.accepted.push({ kind: "start", total: event.total });

      return;
    }

    if (event.event === "progress") {
      this.accepted.push({
        kind: "progress",
        done: event.done,
        total: event.total,
      });

      return;
    }

    if (event.event === "result") {
      this.result(event);

      return;
    }

    if (event.event === "settled") {
      this.settle(event);
    }
  }

  private refuse(error: InvalidEntity): never {
    this.refusals.push(error.message);

    throw error;
  }

  private last<K extends Accepted["kind"]>(
    kind: K,
  ): Extract<Accepted, { kind: K }> | null {
    for (let at = this.accepted.length - 1; at >= 0; at -= 1) {
      const one = this.accepted[at] as Accepted;

      if (one.kind === kind) {
        return one as Extract<Accepted, { kind: K }>;
      }
    }

    return null;
  }

  private facts(): Facts | null {
    return this.last("settled")?.facts ?? null;
  }

  private tail(): boolean {
    for (let at = this.accepted.length - 1; at >= 0; at -= 1) {
      const kind = (this.accepted[at] as Accepted).kind;

      if (kind === "result") {
        return true;
      }

      if (kind === "settled") {
        return false;
      }
    }

    return false;
  }

  private startTotal(): number | null {
    return this.last("start")?.total ?? null;
  }

  private progress(): { done: number; total: number } | null {
    return this.last("progress");
  }

  private result(event: Extract<PluginEvent, { event: "result" }>): void {
    const findings = event.findings ?? [];
    const overlay = event.overlay ?? {};

    for (const finding of findings) {
      if (typeof finding.id !== "string" || finding.id === "") {
        this.refuse(
          new InvalidEntity(
            "ResultAccumulator",
            "a finding has an empty id",
            "",
          ),
        );
      }
    }

    for (const [metric, byId] of Object.entries(overlay)) {
      const declared = this.input.metrics.find((one) => one.name === metric);

      if (declared === undefined) {
        this.refuse(
          new InvalidEntity(
            "ResultAccumulator",
            "the overlay names an undeclared metric",
            metric,
          ),
        );
      }

      for (const [id, value] of Object.entries(byId)) {
        const idProblem = new MetricRule(declared).idProblem(id);

        if (idProblem !== null) {
          this.refuse(
            new InvalidEntity(
              "ResultAccumulator",
              `overlay ${metric} ${idProblem}`,
              value,
            ),
          );
        }

        const problem = new MetricRule(declared).valueProblem(value);

        if (problem !== null) {
          this.refuse(
            new InvalidEntity(
              "ResultAccumulator",
              `overlay ${metric} ${id} ${problem}`,
              value,
            ),
          );
        }
      }
    }

    for (const finding of findings) {
      this.findings.set(finding.id as string, finding as ReportedFinding);
    }

    for (const [metric, byId] of Object.entries(overlay)) {
      const held =
        this.overlay.get(metric) ?? new Map<string, number | boolean>();

      for (const [id, value] of Object.entries(byId)) {
        held.set(id, value);
      }

      this.overlay.set(metric, held);
    }

    this.accepted.push({ kind: "result" });
  }

  private settle(event: Extract<PluginEvent, { event: "settled" }>): void {
    if (this.input.scope.kind === "commit" && event.modified) {
      this.refuse(
        new InvalidEntity(
          "ResultAccumulator",
          "a commit document cannot be modified",
          event.modified,
        ),
      );
    }

    const { event: _kind, ...facts } = event;

    this.accepted.push({ kind: "settled", facts: facts as Facts });
  }

  refused(): number {
    return this.refusals.length;
  }

  firstReason(): string | null {
    return this.refusals[0] ?? null;
  }

  hasSettled(): boolean {
    return this.facts() !== null;
  }

  hasUnsettledTail(): boolean {
    return this.tail();
  }

  settledComplete(): boolean {
    const facts = this.facts();

    return (
      facts !== null &&
      facts.partial === undefined &&
      facts.stopped === undefined
    );
  }

  hasResults(): boolean {
    return this.findings.size > 0 || this.overlay.size > 0;
  }

  reporting(): boolean {
    return this.hasSettled() || this.hasResults() || this.refused() > 0;
  }

  ending(sound: boolean, staging: string | null): AccumulatorEnding {
    const refused = this.refused() > 0 || staging !== null;
    const complete =
      sound && !refused && this.hasSettled() && !this.hasUnsettledTail();
    const reason =
      !sound || complete
        ? null
        : refused
          ? `a result was refused: ${this.firstReason() ?? staging}`
          : "the plugin ended without settling its results";

    return { complete, ending: complete ? "complete" : "checkpoint", reason };
  }

  render(fallback: TailFallback): Accumulated {
    const settled = this.facts();
    const facts: Facts = settled ?? {
      modified: fallback.modified,
      settings: {},
    };
    const unsettled = this.tail() || settled === null;
    const progress = this.progress();
    const extra: Record<string, unknown> = {};

    for (const key of FACT_KEYS) {
      if (facts[key] !== undefined) {
        extra[key] = facts[key];
      }
    }

    if (unsettled && extra.stopped === undefined) {
      extra.partial = {
        measured: progress?.done ?? 0,
        total: progress?.total ?? this.startTotal() ?? 0,
      };
    }

    const document: AccumulatedDocument = {
      findings_version: 2,
      sensor: { name: this.input.name, version: this.input.version },
      commit: this.input.commit,
      modified: facts.modified,
      settings: facts.settings,
      findings: [...this.findings.values()].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      ),
      ...extra,
    };

    const values: AccumulatedOverlay["values"] = {};

    for (const [metric, byId] of [...this.overlay.entries()].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      values[metric] = Object.fromEntries(
        [...byId.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }

    return {
      document,
      overlay:
        this.overlay.size === 0
          ? null
          : { metrics: [...this.input.metrics], values },
    };
  }

  demoted(fallback: TailFallback): Accumulated {
    const rendered = this.render(fallback);
    const { document } = rendered;

    if (document.partial === undefined && document.stopped === undefined) {
      const progress = this.progress();
      const counts = document.counts as
        | { measured: number; total: number }
        | undefined;

      return {
        ...rendered,
        document: {
          ...document,
          partial: {
            measured: counts?.measured ?? progress?.done ?? 0,
            total: counts?.total ?? progress?.total ?? this.startTotal() ?? 0,
          },
        },
      };
    }

    return rendered;
  }

  complete(fallback: TailFallback): Accumulated {
    return this.render(fallback);
  }
}
