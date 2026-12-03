import {
  type AppSettings,
  DiscoverPluginsUseCase,
  StoredAppSettings,
} from "@recognizer/core";
import { AppSettingsAdapter } from "../adapters/filesystem/app-settings-adapter.js";
import type { Io } from "../cli.js";
import { manifestPorts } from "../manifest-ports.js";

export interface WireSettings {
  editor: string;
  describing: {
    batchSize: number;
    confirmAboveUsd: number;
    published: Record<string, string | number | boolean>;
  };
  setup: { model: string };
}

function describerSettings(io: Io): readonly unknown[] {
  for (const plugin of new DiscoverPluginsUseCase(manifestPorts(io)).discover([
    "describer",
  ]).plugins) {
    const { settings } = plugin.manifest;

    if (
      settings.some(
        (one) => (one as Record<string, unknown> | null)?.scope === "machine",
      )
    ) {
      return settings;
    }
  }

  return [];
}

function toWire(settings: AppSettings): WireSettings {
  return {
    editor: settings.editor,
    describing: {
      batchSize: settings.describing.batch_size,
      confirmAboveUsd: settings.describing.confirm_above_usd,
      published: settings.describing.published,
    },
    setup: settings.setup,
  };
}

function fromWire(wire: WireSettings): AppSettings {
  return {
    editor: wire.editor,
    describing: {
      batch_size: wire.describing.batchSize,
      confirm_above_usd: wire.describing.confirmAboveUsd,
      published: wire.describing.published ?? {},
    },
    setup: { model: wire.setup.model },
  };
}

function published(io: Io) {
  return { describerSettings: () => describerSettings(io) };
}

export function settingsReadReply(
  io: Io,
  args: Record<string, unknown>,
): { problem: string | null; settings: WireSettings | null } {
  const read = StoredAppSettings.loadedFrom(new AppSettingsAdapter(io)).read(
    published(io),
    args.with_defaults === true,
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
  const repository = new AppSettingsAdapter(io);
  const saved = StoredAppSettings.loadedFrom(repository).saved(
    fromWire(args.settings as WireSettings),
    published(io),
  );

  if (saved.object !== null) {
    repository.store(saved.object);
  }

  return { problem: saved.problem };
}
