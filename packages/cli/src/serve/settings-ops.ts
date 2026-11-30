import {
  type AppSettings,
  discoverPlugins,
  publishedModel,
  readAppSettings,
  saveAppSettings,
} from "@recognizer/core";
import { AppSettingsAdapter } from "../adapters/filesystem/app-settings-adapter.js";
import type { Io } from "../cli.js";
import { manifestPorts } from "../manifest-ports.js";

export interface WireSettings {
  editor: string;
  describing: {
    model: string | null;
    batchSize: number;
    confirmAboveUsd: number;
  };
  setup: { model: string };
}

function describerModel(io: Io): string | null {
  for (const plugin of discoverPlugins(manifestPorts(io), ["describer"])
    .plugins) {
    const model = publishedModel(plugin.manifest.settings);

    if (model !== null) {
      return model;
    }
  }

  return null;
}

function toWire(settings: AppSettings): WireSettings {
  return {
    editor: settings.editor,
    describing: {
      model: settings.describing.model,
      batchSize: settings.describing.batch_size,
      confirmAboveUsd: settings.describing.confirm_above_usd,
    },
    setup: settings.setup,
  };
}

function fromWire(wire: WireSettings): AppSettings {
  return {
    editor: wire.editor,
    describing: {
      model: wire.describing.model ?? null,
      batch_size: wire.describing.batchSize,
      confirm_above_usd: wire.describing.confirmAboveUsd,
    },
    setup: { model: wire.setup.model },
  };
}

function published(io: Io) {
  return { describerModel: () => describerModel(io) };
}

export function settingsReadReply(
  io: Io,
  args: Record<string, unknown>,
): { problem: string | null; settings: WireSettings | null } {
  const read = readAppSettings(
    new AppSettingsAdapter(io),
    published(io),
    args.with_model_default === true,
  );

  return {
    problem: read.problem,
    settings: read.settings === null ? null : toWire(read.settings),
  };
}

export function settingsWriteReply(
  io: Io,
  args: Record<string, unknown>,
): { problem: string | null } {
  return saveAppSettings(
    new AppSettingsAdapter(io),
    fromWire(args.settings as WireSettings),
    published(io),
  );
}
