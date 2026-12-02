import { findingGroupKey, findingsSeverity } from "@recognizer/core";
import { EMPTY_CATALOG, type FindingCatalog } from "./finding-catalog";
import { type FindingRow, orderFindings } from "./findings-order";

export type GroupHelp = { means: string; todo: string };

export type FindingGroupModel = {
  key: string;
  name: string;
  help: GroupHelp | null;
  severity: "violation" | "warning";
  rows: FindingRow[];
};

export function kindLabel(kind: string): string {
  const words = kind.replace(/[-_]+/g, " ").trim();

  return words === "" ? kind : words[0]?.toUpperCase() + words.slice(1);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function ownerOf(
  catalog: FindingCatalog,
  key: string,
): string | undefined {
  return catalog.sensorOf(key);
}

export function groupOf(
  row: FindingRow,
  catalog: FindingCatalog = EMPTY_CATALOG,
): {
  key: string;
  name: string;
  help: GroupHelp | null;
} {
  if (row.reported) {
    return { key: `report:${row.sensor}`, name: row.sensor, help: null };
  }

  const planned = catalog.groupFor(row.kind);

  if (planned) {
    return { key: planned.key, name: planned.name, help: planned.help };
  }

  return {
    key: findingGroupKey(row.kind),
    name: kindLabel(row.kind),
    help: null,
  };
}

export function groupsOf(
  rows: FindingRow[],
  catalog: FindingCatalog = EMPTY_CATALOG,
): FindingGroupModel[] {
  const ordered = orderFindings(rows);
  const byKey = new Map<string, FindingGroupModel>();

  for (const row of ordered) {
    const { key, name, help } = groupOf(row, catalog);
    const group = byKey.get(key) ?? {
      key,
      name,
      help,
      severity: findingsSeverity([]),
      rows: [],
    };

    group.rows.push(row);
    group.severity = findingsSeverity(group.rows);

    byKey.set(key, group);
  }

  const all = [...byKey.values()];
  const fixed = [
    ...new Set(
      catalog.groups.flatMap((one) => all.filter((g) => g.key === one.key)),
    ),
  ];
  const reports = all.filter((g) => g.key.startsWith("report:"));
  const others = all
    .filter((g) => !fixed.includes(g) && !reports.includes(g))
    .sort((a, b) => compare(a.name, b.name));

  return [...fixed, ...reports, ...others];
}

export function withEmptyGroups(
  groups: FindingGroupModel[],
  noneYet: (sensor: string) => boolean,
  catalog: FindingCatalog = EMPTY_CATALOG,
): FindingGroupModel[] {
  const present = new Set(groups.map(({ key }) => key));
  const empty = (
    key: string,
    name: string,
    help: GroupHelp | null,
  ): FindingGroupModel => ({
    key,
    name,
    help,
    severity: findingsSeverity([]),
    rows: [],
  });
  const seen = new Set<string>();
  const planned = catalog.groups
    .filter((one) => {
      const wanted =
        !present.has(one.key) && !seen.has(one.key) && noneYet(one.sensor);

      seen.add(one.key);

      return wanted;
    })
    .map((one) => empty(one.key, one.name, one.help));
  const all = [...groups, ...planned];
  const ordered = catalog.groups
    .flatMap((one) => all.filter((g) => g.key === one.key))
    .filter((g, at, list) => list.indexOf(g) === at);

  return [...ordered, ...groups.filter((g) => !ordered.includes(g))];
}
