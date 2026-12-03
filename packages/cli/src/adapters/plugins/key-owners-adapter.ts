import {
  type InstalledSensorEntry,
  type KeyEntry,
  type KeyOwners,
  PlaceholderSet,
  RegisteredPluginSet,
  type RepositoryRoot,
  type SectionEntry,
  UnansweredOwner,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import keySchema from "../../generated/config-keys.schema.json" with {
  type: "json",
};
import { manifestPorts } from "../../manifest-ports.js";

interface Published {
  id: string;
  label: string;
  sensor: InstalledSensorEntry;
}

const SENSORS_OWNER = "sensors";

const KEY_FIELDS = new Set(
  Object.keys(keySchema.properties.keys.items.properties),
);

const SECTION_FIELDS = new Set(
  Object.keys(keySchema.properties.sections.items.properties),
);

const PLACEHOLDER = /<([a-z][a-z0-9_]*)>/g;

function placeholdersIn(key: string): string[] {
  return [...key.matchAll(PLACEHOLDER)].map((found) => found[1] ?? "");
}

function keysOf(sensor: InstalledSensorEntry): string[] {
  const suite = sensor.suite_keys;

  return [
    ...(sensor.settings as KeyEntry[]).map((entry) => entry.key),
    ...(suite === undefined
      ? []
      : [
          (suite.section as SectionEntry).key,
          ...(suite.keys as KeyEntry[]).map((entry) => entry.key),
        ]),
  ];
}

function only<T>(fields: Set<string>, entry: T): T {
  return Object.fromEntries(
    Object.entries(entry as Record<string, unknown>).filter(([name]) =>
      fields.has(name),
    ),
  ) as T;
}

function keyEntryOf(entry: KeyEntry): KeyEntry {
  return only(KEY_FIELDS, entry);
}

function sameEntry(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export class KeyOwnersAdapter implements KeyOwners {
  constructor(private readonly io: Io) {}

  schemas(_root?: RepositoryRoot) {
    const ports = manifestPorts(this.io);
    const path = new RegisteredPluginSet(
      ports.registrations.entries().plugins,
    ).installedSensors((words) => ports.manifests.readCommand(words));
    const published: Published[] = path.sensors.map((sensor) => ({
      id: sensor.name,
      label: `sensors.${sensor.name}`,
      sensor,
    }));
    const installed = {
      sensors: published,
      unreadable: path.unreadable.map((one) => ({
        label: `sensors.${one.name}`,
        reason: one.reason,
      })),
    };
    const suiteKeys = new Map<string, KeyEntry>();
    const sections = new Map<string, SectionEntry>();
    const placeholders: Record<string, string> = {};
    const refused = new Set<string>();
    const conflicts: string[] = [];
    const answering = [...installed.sensors].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );

    const refuse = (item: Published, reason: string) => {
      refused.add(item.id);
      conflicts.push(UnansweredOwner.of(item.label, reason).line());
    };

    for (const item of answering) {
      const { sensor } = item;
      const reserved = (sensor.settings as KeyEntry[]).find(
        (entry) => entry.key === "manifest",
      );

      if (reserved !== undefined) {
        refuse(
          item,
          "its setting manifest is reserved for the manifest command",
        );

        continue;
      }

      const undeclared = keysOf(sensor).find((key) =>
        placeholdersIn(key).some(
          (name) => sensor.placeholders[name] === undefined,
        ),
      );

      if (undeclared !== undefined) {
        const name = placeholdersIn(undeclared).find(
          (one) => sensor.placeholders[one] === undefined,
        );

        refuse(
          item,
          `its key ${undeclared} uses the placeholder <${name}> that it does not declare`,
        );

        continue;
      }

      const patterns = Object.entries(
        new PlaceholderSet(sensor.placeholders).patterns(),
      );
      const differing = patterns.find(
        ([name, pattern]) =>
          placeholders[name] !== undefined && placeholders[name] !== pattern,
      );

      if (differing !== undefined) {
        refuse(
          item,
          `its placeholder <${differing[0]}> is defined differently by another sensor`,
        );

        continue;
      }

      if (sensor.suite_keys !== undefined) {
        const section = only(
          SECTION_FIELDS,
          sensor.suite_keys.section as SectionEntry,
        );
        const entries = (sensor.suite_keys.keys as KeyEntry[]).map(keyEntryOf);
        const clash =
          (sections.has(section.key) &&
          !sameEntry(sections.get(section.key), section)
            ? section.key
            : undefined) ??
          entries.find(
            (entry) =>
              suiteKeys.has(entry.key) &&
              !sameEntry(suiteKeys.get(entry.key), entry),
          )?.key;

        if (clash !== undefined) {
          refuse(
            item,
            `its suite key ${clash} is defined differently by another sensor`,
          );

          continue;
        }

        sections.set(section.key, section);

        for (const entry of entries) {
          suiteKeys.set(entry.key, entry);
        }
      }

      for (const [name, pattern] of patterns) {
        placeholders[name] = pattern;
      }
    }

    const keys: KeyEntry[] = [...suiteKeys.values()];

    for (const { id, sensor } of installed.sensors) {
      if (refused.has(id)) {
        continue;
      }

      for (const entry of sensor.settings as KeyEntry[]) {
        keys.push({
          ...keyEntryOf(entry),
          key: `sensors.${id}.${entry.key}`,
        });
      }
    }

    return {
      schema: {
        keys_version: 1 as const,
        owner: SENSORS_OWNER,
        placeholders,
        sections: [...sections.values()],
        keys,
      },
      notAnswering: [
        ...installed.unreadable.map((one) =>
          UnansweredOwner.of(one.label, one.reason).line(),
        ),
        ...conflicts,
      ],
    };
  }
}
