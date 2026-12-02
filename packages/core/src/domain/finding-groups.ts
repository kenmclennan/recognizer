import type { Finding } from "./finding.js";
import { compareFindings, findingsSeverity } from "./finding-order.js";

export type GroupHelp = { means: string; todo: string };

export type PublishedFindingGroup = {
  key: string;
  name: string;
  help: GroupHelp;
  sensor: string;
  pattern: string;
};

export type PublishedFindingGroups = {
  readonly groups: readonly PublishedFindingGroup[];
};

export type GroupedFinding = {
  kind: string;
  sensor: string;
  reported: boolean;
  record: Finding;
};

export type FindingGroupModel<T extends GroupedFinding> = {
  key: string;
  name: string;
  help: GroupHelp | null;
  severity: Finding["severity"];
  rows: T[];
};

export const NO_PUBLISHED_GROUPS: PublishedFindingGroups = { groups: [] };

export function findingGroupKey(pattern: string): string {
  const fixed: string[] = [];

  for (const segment of pattern.split(".")) {
    if (segment.startsWith("<")) {
      break;
    }

    fixed.push(segment);
  }

  return `kind:${fixed.join(".")}`;
}

export function matchKind(
  entryKind: string,
  recordKind: string,
): Record<string, string> | null {
  const wanted = entryKind.split(".");
  const actual = recordKind.split(".");

  if (wanted.length !== actual.length) {
    return null;
  }

  const bindings: Record<string, string> = {};

  for (const [index, segment] of wanted.entries()) {
    const value = actual[index] as string;
    const placeholder = /^<([a-z][a-z0-9_]*)>$/.exec(segment);

    if (placeholder !== null) {
      bindings[placeholder[1] as string] = value;
    } else if (segment !== value) {
      return null;
    }
  }

  return bindings;
}

export function kindLabel(kind: string): string {
  const words = kind.replace(/[-_]+/g, " ").trim();

  return words === "" ? kind : words[0]?.toUpperCase() + words.slice(1);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function publishedGroupFor<G extends PublishedFindingGroup>(
  groups: readonly G[],
  kind: string,
): G | undefined {
  return groups.find((group) => {
    const bindings = matchKind(group.pattern, kind);

    return (
      bindings !== null &&
      Object.values(bindings).every((value) => value !== "")
    );
  });
}

export function ownerOf(
  published: PublishedFindingGroups,
  key: string,
): string | undefined {
  return published.groups.find((group) => group.key === key)?.sensor;
}

function groupOf(
  row: GroupedFinding,
  published: PublishedFindingGroups,
): {
  key: string;
  name: string;
  help: GroupHelp | null;
} {
  if (row.reported) {
    return { key: `report:${row.sensor}`, name: row.sensor, help: null };
  }

  const planned = publishedGroupFor(published.groups, row.kind);

  if (planned) {
    return { key: planned.key, name: planned.name, help: planned.help };
  }

  return {
    key: findingGroupKey(row.kind),
    name: kindLabel(row.kind),
    help: null,
  };
}

export function groupsOf<T extends GroupedFinding>(
  rows: readonly T[],
  published: PublishedFindingGroups = NO_PUBLISHED_GROUPS,
): FindingGroupModel<T>[] {
  const ordered = [...rows].sort((a, b) => compareFindings(a.record, b.record));
  const byKey = new Map<string, FindingGroupModel<T>>();

  for (const row of ordered) {
    const { key, name, help } = groupOf(row, published);
    const group = byKey.get(key) ?? {
      key,
      name,
      help,
      severity: findingsSeverity([]),
      rows: [],
    };

    group.rows.push(row);
    group.severity = findingsSeverity(group.rows.map((one) => one.record));

    byKey.set(key, group);
  }

  const all = [...byKey.values()];
  const fixed = [
    ...new Set(
      published.groups.flatMap((one) => all.filter((g) => g.key === one.key)),
    ),
  ];
  const reports = all.filter((g) => g.key.startsWith("report:"));
  const others = all
    .filter((g) => !fixed.includes(g) && !reports.includes(g))
    .sort((a, b) => compare(a.name, b.name));

  return [...fixed, ...reports, ...others];
}

export function withEmptyGroups<T extends GroupedFinding>(
  groups: FindingGroupModel<T>[],
  noneYet: (sensor: string) => boolean,
  published: PublishedFindingGroups = NO_PUBLISHED_GROUPS,
): FindingGroupModel<T>[] {
  const present = new Set(groups.map(({ key }) => key));
  const empty = (
    key: string,
    name: string,
    help: GroupHelp | null,
  ): FindingGroupModel<T> => ({
    key,
    name,
    help,
    severity: findingsSeverity([]),
    rows: [],
  });
  const seen = new Set<string>();
  const planned = published.groups
    .filter((one) => {
      const wanted =
        !present.has(one.key) && !seen.has(one.key) && noneYet(one.sensor);

      seen.add(one.key);

      return wanted;
    })
    .map((one) => empty(one.key, one.name, one.help));
  const all = [...groups, ...planned];
  const ordered = published.groups
    .flatMap((one) => all.filter((g) => g.key === one.key))
    .filter((g, at, list) => list.indexOf(g) === at);

  return [...ordered, ...groups.filter((g) => !ordered.includes(g))];
}
