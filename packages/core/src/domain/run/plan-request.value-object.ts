import type { MissedModules } from "../sensing/missed-modules-search.value-object.js";
import { DESCRIBE_KEY } from "./result-state.value-object.js";
import type { PlanRow, ScanIntent } from "./scan-plan.value-object.js";
import { type ScanTicks, TickSelection } from "./scan-ticks.value-object.js";

export type PlanMode = "bring" | "rescan";

export type PlanRequest = {
  readonly repository: string;
  readonly mode: PlanMode;
  readonly ticks: ScanTicks;
  readonly scope: readonly string[] | null;
  readonly changed: readonly string[];
  readonly added: readonly string[];
};

export type ScanPlanView = {
  readonly intent: ScanIntent;
  readonly dropped: readonly string[];
  readonly modules: number;
  readonly idle: boolean;
  readonly work: Readonly<Record<string, number>>;
  readonly gaps: Readonly<Record<string, readonly string[]>>;
  readonly never: readonly string[];
  readonly missed: readonly MissedModules[];
};

export type PlanFacts = {
  readonly gaps: ReadonlyMap<string, readonly string[]>;
  readonly never: ReadonlySet<string>;
};

export class ScanPlans {
  private constructor(
    private readonly rows: readonly PlanRow[],
    private readonly facts: PlanFacts,
    private readonly all: readonly string[],
  ) {}

  static of(
    rows: readonly PlanRow[],
    facts: PlanFacts,
    all: readonly string[],
  ): ScanPlans {
    return new ScanPlans(rows, facts, all);
  }

  private inOrder(ids: Set<string>, order: readonly string[]): string[] {
    return order.filter((id) => ids.has(id));
  }

  plannedWork(
    describe: number | null,
    sense: readonly string[],
    scoped: number | null,
  ): Record<string, number> {
    const all = this.all.length;
    const scopedNames = this.scopedNames();
    const work: Record<string, number> = {};

    if (describe !== null) {
      work[DESCRIBE_KEY] = describe;
    }

    for (const name of sense) {
      work[name] = scopedNames.has(name) ? (scoped ?? all) : all;
    }

    return work;
  }

  private scopedNames(): Set<string> {
    return new Set(
      this.rows.filter(({ scoped }) => scoped === true).map(({ name }) => name),
    );
  }

  private recorded(): {
    gaps: Record<string, readonly string[]>;
    never: string[];
  } {
    return {
      gaps: Object.fromEntries(this.facts.gaps),
      never: [...this.facts.never],
    };
  }

  planFor(
    request: Pick<
      PlanRequest,
      "mode" | "ticks" | "scope" | "changed" | "added"
    >,
  ): ScanPlanView {
    const { rows, facts, all } = this;
    const scopedNames = this.scopedNames();
    const { mode, ticks, scope, changed, added = [] } = request;
    const phases = TickSelection.of(ticks).phases(rows);
    const order = scope ?? all;
    const seen = this.recorded();

    if (mode === "rescan") {
      const total = order.length;
      const any = phases.describe || phases.sense.length > 0;
      const intent: ScanIntent = {
        describe: phases.describe,
        describeAll: true,
        sense: phases.sense,
        modules: scope !== null && any ? scope : null,
        suites: phases.suitesFor(phases.sense),
      };

      return {
        intent,
        dropped: phases.dropped,
        modules: total,
        idle: false,
        work: this.plannedWork(
          phases.describe ? total : null,
          phases.sense,
          scope !== null && any ? scope.length : null,
        ),
        ...seen,
        missed: [],
      };
    }

    const gapOfRow = (name: string): readonly string[] =>
      facts.gaps.get(name) ?? [];
    const describe = phases.describe && gapOfRow(DESCRIBE_KEY).length > 0;
    const sense = phases.sense.filter(
      (name) =>
        !facts.gaps.has(name) ||
        facts.never.has(name) ||
        changed.length > 0 ||
        gapOfRow(name).length > 0,
    );
    const scopedIds = new Set<string>();

    if (describe) {
      for (const id of gapOfRow(DESCRIBE_KEY)) {
        scopedIds.add(id);
      }
    }

    for (const name of sense.filter((one) => scopedNames.has(one))) {
      for (const id of [...gapOfRow(name), ...changed]) {
        scopedIds.add(id);
      }
    }

    const known = new Set(all);
    const unscanned = [...scopedIds]
      .filter((id) => added.includes(id) && !known.has(id))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const listed = [...this.inOrder(scopedIds, order), ...unscanned];
    const planModules = listed.length === 0 ? null : listed;
    const intent: ScanIntent = {
      describe,
      describeAll: false,
      sense,
      modules: planModules,
      suites: phases.suitesFor(sense),
    };
    const anyGap = [...facts.gaps.values()].some((ids) => ids.length > 0);

    return {
      intent,
      dropped: phases.dropped,
      modules: changed.length,
      idle: !describe && sense.length === 0 && !anyGap && changed.length === 0,
      work: this.plannedWork(
        describe ? gapOfRow(DESCRIBE_KEY).length + unscanned.length : null,
        sense,
        planModules === null ? null : planModules.length,
      ),
      ...seen,
      missed: [],
    };
  }
}
