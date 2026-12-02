import type { KeyEntry } from "./published-keys.value-object.js";

export type SettingScope = "repository" | "machine";

export type SettingSwitch = { key: string } | { value: true } | { unset: true };

export interface Setting extends KeyEntry {
  readonly label?: string;
  readonly labels?: Record<string, string>;
  readonly unit?: string;
  readonly units?: Record<string, string>;
  readonly order?: number;
  readonly limit?: {
    metric: string;
    direction: "above" | "below";
    severity?: string;
  };
  readonly section?: string;
  readonly scope?: SettingScope;
  readonly switch?: SettingSwitch;
  readonly choices_by?: { key: string; choices: Record<string, string[]> };
}

export interface CorePane {
  readonly id: string;
  readonly name: string;
  readonly group: SettingScope;
  readonly settings: Setting[];
}

const MACHINE: Setting[] = [
  {
    key: "editor",
    type: "string",
    default_text: "System default",
    scope: "machine",
    label: "Open files in",
    unit: "app or command",
    description:
      "an app name such as Sublime Text, or a command such as code -g {file}:{line}; without {file} and {line} the file opens at the top; terminal editors are not supported",
    example: "editor Sublime Text",
    order: 1,
  },
  {
    key: "describing.batch_size",
    type: "integer",
    minimum: 1,
    maximum: 16,
    default: 4,
    scope: "machine",
    label: "Batch size",
    unit: "files at a time",
    description: "how many files a describe request carries",
    example: "describing.batch_size 8",
    order: 2,
  },
  {
    key: "describing.confirm_above_usd",
    type: "number",
    minimum: 0,
    maximum: 10000,
    default: 5,
    scope: "machine",
    label: "Ask before spending over",
    unit: "USD",
    description:
      "a scan asks before describing when its estimated cost, at API prices, is above this",
    example: "describing.confirm_above_usd 2",
    order: 3,
  },
  {
    key: "setup.model",
    type: "string",
    default: "sonnet",
    scope: "machine",
    label: "Model",
    description:
      "the model the setup assistant runs in the Setup modal; applying the changes it proposes runs no model",
    example: "setup.model sonnet",
    order: 1,
  },
];

export class CoreSettings {
  private constructor(private readonly settings: readonly Setting[]) {}

  static machine(): CoreSettings {
    return new CoreSettings(MACHINE);
  }

  setting(key: string): Setting {
    const found = this.settings.find((one) => one.key === key);

    if (found === undefined) {
      throw new Error(`no machine setting ${key}`);
    }

    return found;
  }
}

export const CORE_PANES: CorePane[] = [
  {
    id: "editor",
    name: "Editor",
    group: "machine",
    settings: MACHINE.filter((one) => one.key === "editor"),
  },
  {
    id: "describing",
    name: "Describing",
    group: "machine",
    settings: MACHINE.filter((one) => one.key.startsWith("describing.")),
  },
  {
    id: "setup",
    name: "Setup",
    group: "machine",
    settings: MACHINE.filter((one) => one.key === "setup.model"),
  },
];
