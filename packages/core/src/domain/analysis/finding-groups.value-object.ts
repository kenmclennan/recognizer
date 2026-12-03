import type { Finding } from "./finding.entity.js";
import { FindingOrder, FindingsTally } from "./finding-order.value-object.js";

export type GroupHelp = { readonly means: string; readonly todo: string };

export type PublishedFindingGroup = {
  readonly key: string;
  readonly name: string;
  readonly help: GroupHelp;
  readonly sensor: string;
  readonly pattern: string;
};

export type PublishedFindingGroups = {
  readonly groups: readonly PublishedFindingGroup[];
};

export type GroupedFinding = {
  readonly kind: string;
  readonly sensor: string;
  readonly reported: boolean;
  readonly record: Finding;
};

export type FindingGroupModel<T extends GroupedFinding> = {
  readonly key: string;
  readonly name: string;
  readonly help: GroupHelp | null;
  readonly severity: Finding["severity"];
  readonly rows: readonly T[];
};

export class KindPattern {
  constructor(private readonly pattern: string) {}

  groupKey(): string {
    const fixed: string[] = [];

    for (const segment of this.pattern.split(".")) {
      if (segment.startsWith("<")) {
        break;
      }

      fixed.push(segment);
    }

    return `kind:${fixed.join(".")}`;
  }

  match(kind: string): Record<string, string> | null {
    const wanted = this.pattern.split(".");
    const actual = kind.split(".");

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

  covers(kind: string): boolean {
    const bindings = this.match(kind);

    return (
      bindings !== null &&
      Object.values(bindings).every((value) => value !== "")
    );
  }
}

export class FindingKind {
  constructor(private readonly kind: string) {}

  label(): string {
    const words = this.kind.replace(/[-_]+/g, " ").trim();

    return words === "" ? this.kind : words[0]?.toUpperCase() + words.slice(1);
  }
}

export class FindingGrouping<
  G extends PublishedFindingGroup = PublishedFindingGroup,
> {
  constructor(
    private readonly published: { readonly groups: readonly G[] } = {
      groups: [],
    },
  ) {}

  groupFor(kind: string): G | undefined {
    return this.published.groups.find((group) =>
      new KindPattern(group.pattern).covers(kind),
    );
  }

  ownerOf(key: string): string | undefined {
    return this.published.groups.find((group) => group.key === key)?.sensor;
  }

  groupsOf<T extends GroupedFinding>(
    rows: readonly T[],
  ): FindingGroupModel<T>[] {
    const ordered = new FindingOrder(rows, (row) => row.record).sorted();
    const byKey = new Map<
      string,
      { key: string; name: string; help: GroupHelp | null; rows: T[] }
    >();

    for (const row of ordered) {
      const { key, name, help } = this.headingOf(row);
      const group = byKey.get(key) ?? { key, name, help, rows: [] };

      group.rows.push(row);
      byKey.set(key, group);
    }

    const all = [...byKey.values()].map(
      (group): FindingGroupModel<T> => ({
        ...group,
        severity: new FindingsTally(
          group.rows.map((one) => one.record),
        ).severity(),
      }),
    );
    const fixed = [
      ...new Set(
        this.published.groups.flatMap((one) =>
          all.filter((g) => g.key === one.key),
        ),
      ),
    ];
    const reports = all.filter((g) => g.key.startsWith("report:"));
    const others = all
      .filter((g) => !fixed.includes(g) && !reports.includes(g))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    return [...fixed, ...reports, ...others];
  }

  withEmptyGroups<T extends GroupedFinding>(
    groups: readonly FindingGroupModel<T>[],
    noneYet: (group: G) => boolean,
  ): FindingGroupModel<T>[] {
    const present = new Set(groups.map(({ key }) => key));
    const seen = new Set<string>();
    const planned = this.published.groups
      .filter((one) => {
        const wanted =
          !present.has(one.key) && !seen.has(one.key) && noneYet(one);

        seen.add(one.key);

        return wanted;
      })
      .map(
        (one): FindingGroupModel<T> => ({
          key: one.key,
          name: one.name,
          help: one.help,
          severity: new FindingsTally([]).severity(),
          rows: [],
        }),
      );
    const all = [...groups, ...planned];
    const ordered = this.published.groups
      .flatMap((one) => all.filter((g) => g.key === one.key))
      .filter((g, at, list) => list.indexOf(g) === at);

    return [...ordered, ...groups.filter((g) => !ordered.includes(g))];
  }

  private headingOf(row: GroupedFinding): {
    key: string;
    name: string;
    help: GroupHelp | null;
  } {
    if (row.reported) {
      return { key: `report:${row.sensor}`, name: row.sensor, help: null };
    }

    const planned = this.groupFor(row.kind);

    if (planned) {
      return { key: planned.key, name: planned.name, help: planned.help };
    }

    return {
      key: `unknown:${row.kind}`,
      name: new FindingKind(row.kind).label(),
      help: null,
    };
  }
}
