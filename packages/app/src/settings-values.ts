import type { SettingEdit, Settings } from "./settings-modal-port";

export type StoredSettings = {
  editor: string;
  describing: {
    batchSize: number;
    confirmAboveUsd: number;
    published: Record<string, string | number | boolean>;
  };
  setup: { model: string };
};

export function toValues(stored: StoredSettings): Settings {
  return {
    values: {
      editor: stored.editor,
      ...Object.fromEntries(
        Object.entries(stored.describing.published).map(([key, value]) => [
          `describing.${key}`,
          String(value),
        ]),
      ),
      "describing.batch_size": String(stored.describing.batchSize),
      "describing.confirm_above_usd": String(stored.describing.confirmAboveUsd),
      "setup.model": stored.setup.model,
    },
  };
}

function numberFor(key: string, value: SettingEdit["value"]): number {
  const number = typeof value === "number" ? value : Number(value);

  if (typeof value === "boolean" || !Number.isFinite(number)) {
    throw new Error(`${key} must be a number`);
  }

  return number;
}

function textFor(key: string, value: SettingEdit["value"]): string {
  if (typeof value !== "string") {
    throw new Error(`${key} must be text`);
  }

  return value;
}

export function applyEdits(
  stored: StoredSettings,
  edits: SettingEdit[],
): StoredSettings {
  const next: StoredSettings = {
    editor: stored.editor,
    describing: {
      ...stored.describing,
      published: { ...stored.describing.published },
    },
    setup: { ...stored.setup },
  };

  for (const { key, value } of edits) {
    switch (key) {
      case "editor":
        next.editor = textFor(key, value);
        break;
      case "describing.batch_size":
        next.describing.batchSize = numberFor(key, value);
        break;
      case "describing.confirm_above_usd":
        next.describing.confirmAboveUsd = numberFor(key, value);
        break;
      case "setup.model":
        next.setup.model = textFor(key, value);
        break;
      default:
        if (
          key.startsWith("describing.") &&
          key.length > "describing.".length
        ) {
          next.describing.published[key.slice("describing.".length)] = value;
          break;
        }

        throw new Error(`${key} is not a machine setting`);
    }
  }

  return next;
}
