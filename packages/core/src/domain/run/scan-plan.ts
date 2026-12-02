import type { MissedModules } from "../missed-modules.js";
import { type PlanRow, ScanIntent } from "../scan-plan.js";
import type { ScanTicks } from "../scan-ticks.js";
import { DESCRIBE_KEY } from "./result-state.js";

export type PlanMode = "bring" | "rescan";

export type PlanRequest = {
  repository: string;
  mode: PlanMode;
  ticks: ScanTicks;
  scope: string[] | null;
  changed: string[];
  added: string[];
};

export type ScanPlanView = {
  intent: ScanIntent;
  dropped: string[];
  modules: number;
  idle: boolean;
  work: Record<string, number>;
  gaps: Record<string, string[]>;
  never: string[];
  missed: MissedModules[];
};

export type PlanFacts = {
  gaps: ReadonlyMap<string, string[]>;
  never: ReadonlySet<string>;
};

function inOrder(ids: Set<string>, order: string[]): string[] {
  return order.filter((id) => ids.has(id));
}

function plannedWorkOf(
  describe: number | null,
  sense: string[],
  scoped: number | null,
  all: number,
  scopedNames: ReadonlySet<string>,
): Record<string, number> {
  const work: Record<string, number> = {};

  if (describe !== null) {
    work[DESCRIBE_KEY] = describe;
  }

  for (const name of sense) {
    work[name] = scopedNames.has(name) ? (scoped ?? all) : all;
  }

  return work;
}

function recorded(facts: PlanFacts): {
  gaps: Record<string, string[]>;
  never: string[];
} {
  return {
    gaps: Object.fromEntries(facts.gaps),
    never: [...facts.never],
  };
}

function planFor(
  request: Pick<PlanRequest, "mode" | "ticks" | "scope" | "changed" | "added">,
  rows: PlanRow[],
  facts: PlanFacts,
  all: string[],
): ScanPlanView {
  const { mode, ticks, scope, changed, added = [] } = request;
  const phases = ScanIntent.tickedPhases(ticks, rows);
  const order = scope ?? all;
  const scopedNames = new Set(
    rows.filter(({ scoped }) => scoped === true).map(({ name }) => name),
  );
  const seen = recorded(facts);

  if (mode === "rescan") {
    const total = order.length;
    const any = phases.describe || phases.sense.length > 0;
    const intent: ScanIntent = {
      describe: phases.describe,
      describeAll: true,
      analysis: ticks.analysis,
      sense: phases.sense,
      modules: scope !== null && any ? scope : null,
      suites: ScanIntent.suitesForSense(phases.sense, phases.suites),
    };

    return {
      intent,
      dropped: phases.dropped,
      modules: total,
      idle: false,
      work: plannedWorkOf(
        phases.describe ? total : null,
        phases.sense,
        scope !== null && any ? scope.length : null,
        all.length,
        scopedNames,
      ),
      ...seen,
      missed: [],
    };
  }

  const gapOfRow = (name: string): string[] => facts.gaps.get(name) ?? [];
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
  const listed = [...inOrder(scopedIds, order), ...unscanned];
  const planModules = listed.length === 0 ? null : listed;
  const intent: ScanIntent = {
    describe,
    describeAll: false,
    analysis: ticks.analysis,
    sense,
    modules: planModules,
    suites: ScanIntent.suitesForSense(sense, phases.suites),
  };
  const anyGap = [...facts.gaps.values()].some((ids) => ids.length > 0);

  return {
    intent,
    dropped: phases.dropped,
    modules: changed.length,
    idle: !describe && sense.length === 0 && !anyGap && changed.length === 0,
    work: plannedWorkOf(
      describe ? gapOfRow(DESCRIBE_KEY).length + unscanned.length : null,
      sense,
      planModules === null ? null : planModules.length,
      all.length,
      scopedNames,
    ),
    ...seen,
    missed: [],
  };
}

export const PlanRequest = { planFor };

export const ScanPlanView = { plannedWorkOf };
