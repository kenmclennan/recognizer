import type { EdgeKey } from "../../domain/dependency.js";
import { Neighbours } from "../../domain/neighbours.js";
import type { Repository } from "../../domain/repository.js";
import type { View, ViewStep } from "../../domain/visualisation/view.js";

export type Rename = { from: string; to: string };

export type MissingStep = {
  step: number;
  kind: ViewStep["kind"];
  path: string;
  renamedTo: string | null;
};

export type ViewStaleness = {
  missing: MissingStep[];
  changed: { removed: EdgeKey[]; added: EdgeKey[] } | null;
  newlyRelevant: string[] | null;
  unavailable: string | null;
  stale: boolean;
};

export function viewStaleness(input: {
  view: View;
  now: Repository;
  before: Repository | null;
  renames: Rename[];
  reason?: string | null;
}): ViewStaleness {
  const { view, now, before: earlier, renames, reason = null } = input;
  const resolved = view.resolve(now);
  const current = new Set(Neighbours.moduleNames(now));
  const missing = resolved.unresolved.map((entry) => ({
    step: entry.step,
    kind: entry.kind,
    path: entry.path,
    renamedTo:
      entry.kind === "pick"
        ? (renames.find(
            (rename) => rename.from === entry.path && current.has(rename.to),
          )?.to ?? null)
        : null,
  }));

  if (view.matchesScan(now)) {
    return withVerdict({
      missing,
      changed: { removed: [], added: [] },
      newlyRelevant: [],
      unavailable: null,
    });
  }

  if (earlier === null) {
    return withVerdict({
      missing,
      changed: null,
      newlyRelevant: null,
      unavailable:
        view.commit === null
          ? "view has no commit"
          : `commit ${view.commit} could not be scanned${reason === null ? "" : `: ${reason}`}`,
    });
  }

  const before = new Set(Neighbours.moduleNames(earlier));
  const among = new Set(resolved.modules.filter((id) => before.has(id)));

  return withVerdict({
    missing,
    changed: now.edgeChangesSince(earlier, among),
    newlyRelevant: now.newNeighboursOf(earlier, new Set(resolved.modules)),
    unavailable: null,
  });
}

function withVerdict(report: Omit<ViewStaleness, "stale">): ViewStaleness {
  return { ...report, stale: hasStaleEntries(report) };
}

export function hasStaleEntries(
  staleness: Omit<ViewStaleness, "stale">,
): boolean {
  return (
    staleness.missing.length > 0 ||
    staleness.unavailable !== null ||
    (staleness.changed?.removed.length ?? 0) > 0 ||
    (staleness.changed?.added.length ?? 0) > 0 ||
    (staleness.newlyRelevant?.length ?? 0) > 0
  );
}
