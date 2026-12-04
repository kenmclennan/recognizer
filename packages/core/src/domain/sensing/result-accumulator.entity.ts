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

interface AccumulatorState {
  readonly findings: ReadonlyMap<string, ReportedFinding>;
  readonly overlay: ReadonlyMap<string, ReadonlyMap<string, number | boolean>>;
  readonly accepted: readonly Accepted[];
  readonly refusals: readonly string[];
}

export class ResultAccumulator {
  private constructor(
    private readonly input: ResultAccumulatorInput,
    private readonly state: AccumulatorState,
  ) {}

  static of(input: ResultAccumulatorInput): ResultAccumulator {
    return new ResultAccumulator(input, {
      findings: new Map(),
      overlay: new Map(),
      accepted: [],
      refusals: [],
    });
  }

  take(event: PluginEvent): ResultAccumulator {
    if (event.event === "start") {
      return this.accepting({ kind: "start", total: event.total });
    }

    if (event.event === "progress") {
      return this.accepting({
        kind: "progress",
        done: event.done,
        total: event.total,
      });
    }

    if (event.event === "result") {
      return this.result(event);
    }

    if (event.event === "settled") {
      return this.settle(event);
    }

    return this;
  }

  private with(state: Partial<AccumulatorState>): ResultAccumulator {
    return new ResultAccumulator(this.input, { ...this.state, ...state });
  }

  private accepting(one: Accepted): ResultAccumulator {
    return this.with({ accepted: [...this.state.accepted, one] });
  }

  private refuse(error: InvalidEntity): ResultAccumulator {
    return this.with({ refusals: [...this.state.refusals, error.message] });
  }

  private last<K extends Accepted["kind"]>(
    kind: K,
  ): Extract<Accepted, { kind: K }> | null {
    const { accepted } = this.state;

    for (let at = accepted.length - 1; at >= 0; at -= 1) {
      const one = accepted[at] as Accepted;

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
    const { accepted } = this.state;

    for (let at = accepted.length - 1; at >= 0; at -= 1) {
      const kind = (accepted[at] as Accepted).kind;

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

  private problemOf(
    event: Extract<PluginEvent, { event: "result" }>,
  ): InvalidEntity | null {
    for (const finding of event.findings ?? []) {
      if (typeof finding.id !== "string" || finding.id === "") {
        return new InvalidEntity(
          "ResultAccumulator",
          "a finding has an empty id",
          "",
        );
      }
    }

    for (const [metric, byId] of Object.entries(event.overlay ?? {})) {
      const declared = this.input.metrics.find((one) => one.name === metric);

      if (declared === undefined) {
        return new InvalidEntity(
          "ResultAccumulator",
          "the overlay names an undeclared metric",
          metric,
        );
      }

      for (const [id, value] of Object.entries(byId)) {
        const idProblem = new MetricRule(declared).idProblem(id);

        if (idProblem !== null) {
          return new InvalidEntity(
            "ResultAccumulator",
            `overlay ${metric} ${idProblem}`,
            value,
          );
        }

        const problem = new MetricRule(declared).valueProblem(value);

        if (problem !== null) {
          return new InvalidEntity(
            "ResultAccumulator",
            `overlay ${metric} ${id} ${problem}`,
            value,
          );
        }
      }
    }

    return null;
  }

  private result(
    event: Extract<PluginEvent, { event: "result" }>,
  ): ResultAccumulator {
    const problem = this.problemOf(event);

    if (problem !== null) {
      return this.refuse(problem);
    }

    const findings = new Map(this.state.findings);
    const overlay = new Map(this.state.overlay);

    for (const finding of event.findings ?? []) {
      findings.set(finding.id as string, finding as ReportedFinding);
    }

    for (const [metric, byId] of Object.entries(event.overlay ?? {})) {
      overlay.set(
        metric,
        new Map([...(overlay.get(metric) ?? []), ...Object.entries(byId)]),
      );
    }

    return this.with({
      findings,
      overlay,
      accepted: [...this.state.accepted, { kind: "result" }],
    });
  }

  private settle(
    event: Extract<PluginEvent, { event: "settled" }>,
  ): ResultAccumulator {
    if (this.input.scope.kind === "commit" && event.modified) {
      return this.refuse(
        new InvalidEntity(
          "ResultAccumulator",
          "a commit document cannot be modified",
          event.modified,
        ),
      );
    }

    const { event: _kind, ...facts } = event;

    return this.accepting({ kind: "settled", facts: facts as Facts });
  }

  refused(): number {
    return this.state.refusals.length;
  }

  firstReason(): string | null {
    return this.state.refusals[0] ?? null;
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
    return this.state.findings.size > 0 || this.state.overlay.size > 0;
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
      findings: [...this.state.findings.values()].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      ),
      ...extra,
    };

    const values: AccumulatedOverlay["values"] = {};

    for (const [metric, byId] of [...this.state.overlay.entries()].sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
    )) {
      values[metric] = Object.fromEntries(
        [...byId.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }

    return {
      document,
      overlay:
        this.state.overlay.size === 0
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
