import { PluginOrder } from "../plugins/plugin-order.value-object.js";
import { CORE_PANES, type Setting } from "./core-settings.value-object.js";
import { KeyLookup } from "./key-lookup.value-object.js";
import type { PublishedKeys } from "./published-keys.value-object.js";

export type PaneGroup = "machine" | "repository";

export interface PaneSection {
  readonly title: string | null;
  readonly settings: Setting[];
}

export interface SettingsPane {
  readonly id: string;
  readonly name: string;
  readonly group: PaneGroup;
  readonly core: boolean;
  readonly sections: PaneSection[];
  readonly suites?: { keys: Setting[] };
}

export interface PaneSensor {
  readonly name: string;
  readonly display: string;
  readonly settings_title?: string;
  readonly runs_tests: boolean;
  readonly suite_keys?: { section: unknown; keys: unknown[] };
  readonly settings: unknown[];
}

export interface PaneDescriber {
  readonly name: string;
  readonly display: string;
  readonly settings_title?: string;
  readonly settings: unknown[];
}

export interface PaneSources {
  readonly sensors: readonly PaneSensor[];
  readonly describers: readonly PaneDescriber[];
  readonly published: PublishedKeys;
}

const PLACEHOLDER = /<[a-z][a-z0-9_]*>/;

const DESCRIBING = "describing";

export class SettingsPanes {
  private constructor(private readonly sources: PaneSources) {}

  static of(sources: PaneSources): SettingsPanes {
    return new SettingsPanes(sources);
  }

  panes(): SettingsPane[] {
    const { published } = this.sources;
    const machinePanes: SettingsPane[] = [];
    const repositoryPanes: SettingsPane[] = [];
    const pluginRepository: SettingsPane[] = [];
    const suitePanes: SettingsPane[] = [];
    const addedToDescribing: Setting[] = [];

    const plugins = new PluginOrder([
      ...this.sources.describers.map((one) => ({ ...one, sensor: false })),
      ...this.sources.sensors.map((one) => ({ ...one, sensor: true })),
    ]).sorted();

    for (const plugin of plugins) {
      const fields = this.pluginFields(
        plugin.settings,
        (key) =>
          plugin.sensor ? `sensors.${plugin.name}.${key}` : `describer.${key}`,
        (key) => `${DESCRIBING}.${key}`,
      );

      addedToDescribing.push(...fields.machine);

      if (fields.repository.length > 0) {
        pluginRepository.push({
          id: plugin.name,
          name: plugin.settings_title ?? plugin.display,
          group: "repository",
          core: false,
          sections: this.sectionsOf(this.withScope(fields.repository)),
        });
      }
    }

    for (const core of CORE_PANES) {
      const settings =
        core.id === DESCRIBING
          ? this.ordered([...core.settings, ...addedToDescribing])
          : core.settings.filter(
              (one) => core.group === "machine" || this.known(one.key),
            );

      if (settings.length === 0) {
        continue;
      }

      (core.group === "machine" ? machinePanes : repositoryPanes).push({
        id: core.id,
        name: core.name,
        group: core.group,
        core: true,
        sections: this.sectionsOf(this.withScope(settings)),
      });
    }

    const suiteSensor = this.sources.sensors.find(
      (one) => one.runs_tests && one.suite_keys !== undefined,
    );

    if (
      suiteSensor !== undefined &&
      published.keys.some((entry) => entry.key === "tests.<name>.directory")
    ) {
      suitePanes.push({
        id: "suites",
        name: "Test suites",
        group: "repository",
        core: true,
        sections: [],
        suites: { keys: (suiteSensor.suite_keys?.keys ?? []) as Setting[] },
      });
    }

    return [
      ...machinePanes,
      ...repositoryPanes,
      ...pluginRepository,
      ...suitePanes,
    ];
  }

  private known(key: string): boolean {
    const { published } = this.sources;

    return (
      published.keys.some((entry) => entry.key === key) ||
      "found" in KeyLookup.of(published).findKey(key.split("."))
    );
  }

  private ordered(settings: readonly Setting[]): Setting[] {
    return settings
      .map((setting, at) => ({ setting, at }))
      .sort(
        (a, b) =>
          (a.setting.order ?? Number.POSITIVE_INFINITY) -
            (b.setting.order ?? Number.POSITIVE_INFINITY) || a.at - b.at,
      )
      .map(({ setting }) => setting);
  }

  private expanded(setting: Setting, absolute: (key: string) => string) {
    const names: [string | null, string][] =
      setting.labels !== undefined
        ? Object.entries(setting.labels)
        : setting.label !== undefined
          ? [[null, setting.label]]
          : [];

    return names.map(([value, label]): Setting => {
      const { labels, units, defaults, limit, switch: gate, ...rest } = setting;
      const key = (relative: string) =>
        absolute(
          value === null ? relative : relative.replace(PLACEHOLDER, value),
        );
      const unit = value === null ? setting.unit : units?.[value];
      const fallback = value === null ? undefined : defaults?.[value];

      return {
        ...rest,
        ...(fallback === undefined ? {} : { default: fallback }),
        key: key(setting.key),
        label,
        ...(unit === undefined ? {} : { unit }),
        ...(limit?.severity === undefined
          ? {}
          : { limit: { ...limit, severity: key(limit.severity) } }),
        ...(gate !== undefined && "key" in gate
          ? { switch: { key: absolute(gate.key) } }
          : gate === undefined
            ? {}
            : { switch: gate }),
      };
    });
  }

  private sectionsOf(settings: readonly Setting[]): PaneSection[] {
    const found: PaneSection[] = [];

    for (const setting of settings) {
      const title = setting.section ?? null;
      let at = found.find((one) => one.title === title);

      if (at === undefined) {
        at = { title, settings: [] };
        found.push(at);
      }

      at.settings.push(setting);
    }

    return [
      ...found.filter((one) => one.title === null),
      ...found.filter((one) => one.title !== null),
    ];
  }

  private pluginFields(
    settings: readonly unknown[],
    repository: (key: string) => string,
    machine: (key: string) => string,
  ): { repository: Setting[]; machine: Setting[] } {
    const out = { repository: [] as Setting[], machine: [] as Setting[] };

    for (const setting of this.ordered(settings as Setting[])) {
      if (setting.scope === "machine") {
        out.machine.push(...this.expanded(setting, machine));
      } else {
        out.repository.push(
          ...this.expanded(setting, repository).filter((field) =>
            this.known(field.key),
          ),
        );
      }
    }

    return out;
  }

  private stripped(setting: Setting): Setting {
    const { scope, ...rest } = setting;

    return { ...rest, scope: scope ?? "repository" };
  }

  private withScope(settings: Setting[]): Setting[] {
    return settings.map((setting) => this.stripped(setting));
  }
}
