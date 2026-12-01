import type { PublishedFindingEntry } from "@recognizer/core";
import { matchKind, type Sentence } from "recognizer";
import type { InstalledSensors } from "./sensor-run";

export type CatalogGroup = {
  key: string;
  name: string;
  help: { means: string; todo: string };
  sensor: string;
  pattern: string;
  sentence: Sentence;
};

export type FindingCatalog = {
  groups: CatalogGroup[];
  groupFor(kind: string): CatalogGroup | undefined;
  sensorOf(key: string): string | undefined;
};

function groupOf(sensor: string, entry: PublishedFindingEntry): CatalogGroup {
  return {
    key: entry.groupKey,
    name: entry.group.name,
    help: { means: entry.group.means, todo: entry.group.todo },
    sensor,
    pattern: entry.kind,
    sentence: entry.sentence,
  };
}

export function buildCatalog(
  installed: InstalledSensors | null,
): FindingCatalog {
  const groups =
    installed === null || installed.status !== "ok"
      ? []
      : installed.sensors.flatMap((sensor) =>
          sensor.findings.map((entry) => groupOf(sensor.name, entry)),
        );

  return {
    groups,
    groupFor: (kind) =>
      groups.find((group) => {
        const bindings = matchKind(group.pattern, kind);

        return (
          bindings !== null &&
          Object.values(bindings).every((value) => value !== "")
        );
      }),
    sensorOf: (key) => groups.find((group) => group.key === key)?.sensor,
  };
}

export const EMPTY_CATALOG: FindingCatalog = buildCatalog(null);
