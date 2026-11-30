import { join } from "node:path";
import {
  describingValues,
  InvalidRequest,
  type Prices,
  publishedModel,
  readManifestOf,
  splitAtRun,
  storedDescribing,
} from "@recognizer/core";
import { AppSettingsAdapter } from "./adapters/filesystem/app-settings-adapter.js";
import type { Io } from "./cli.js";
import { InputError } from "./errors.js";
import { manifestPorts } from "./manifest-ports.js";

const CONFIG_DIR_ENV = "RECOGNIZER_APP_CONFIG_DIR";

export interface DescribingRead {
  model: string;
  batch_size: number;
  confirm_above_usd: number;
  prices: Prices | undefined;
}

export function appConfigDir(io: Io): string {
  const override = io.env(CONFIG_DIR_ENV);

  if (override !== undefined && override !== "") {
    return override;
  }

  return join(
    io.env("HOME") ?? "",
    "Library",
    "Application Support",
    "com.kenmclennan.recognizer",
  );
}

function readStored(io: Io): Record<string, unknown> {
  try {
    return storedDescribing(new AppSettingsAdapter(io).load());
  } catch (error) {
    if (error instanceof InvalidRequest) {
      throw new InputError(error.messages);
    }

    throw error;
  }
}

export function readDescribing(
  io: Io,
  describer: { command: readonly string[] },
  root: string,
): DescribingRead {
  const stored = readStored(io);
  const split = splitAtRun(describer.command);
  const manifest =
    split === null || split.prefix.length === 0
      ? null
      : readManifestOf(
          manifestPorts(io),
          split.prefix.map((item) => item.split("{repository}").join(root)),
        );

  if (manifest !== null && !manifest.ok) {
    throw new InputError([manifest.reason]);
  }

  const settings = manifest === null ? [] : manifest.manifest.settings;
  const values = describingValues(stored, {
    model: publishedModel(settings),
  });

  if (values.model === null) {
    throw new InputError([
      "describing.model is not set in config.json and the describer publishes no default",
    ]);
  }

  return { ...values, model: values.model, prices: manifest?.manifest.prices };
}
