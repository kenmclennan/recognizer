import { FindingGrouping, type PublishedFindingEntry } from "@recognizer/core";
import type { Sentence } from "recognizer";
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

  const grouping = new FindingGrouping({ groups });

  return {
    groups,
    groupFor: (kind) => grouping.groupFor(kind),
    sensorOf: (key) => grouping.ownerOf(key),
  };
}

export const EMPTY_CATALOG: FindingCatalog = buildCatalog(null);
