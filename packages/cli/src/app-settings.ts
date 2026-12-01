import { join } from "node:path";
import {
  describerValues,
  describingValues,
  InvalidRequest,
  type Prices,
  readManifestOf,
  splitAtRun,
  storedDescribing,
  unsetDescribingProblem,
} from "@recognizer/core";
import { AppSettingsAdapter } from "./adapters/filesystem/app-settings-adapter.js";
import type { Io } from "./cli.js";
import { InputError } from "./errors.js";
import { manifestPorts } from "./manifest-ports.js";

const CONFIG_DIR_ENV = "RECOGNIZER_APP_CONFIG_DIR";

export interface DescribingRead {
  concurrent_runs: number;
  confirm_above_usd: number;
  values: Record<string, string | number | boolean>;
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
  const core = describingValues(stored);
  const values = describerValues(stored, settings);

  for (const [key, value] of Object.entries(stored)) {
    if (
      !(key in values) &&
      key !== "batch_size" &&
      key !== "confirm_above_usd" &&
      (typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean")
    ) {
      values[key] = value;
    }
  }

  const unset = unsetDescribingProblem(describer.command, values);

  if (unset !== null) {
    throw new InputError([unset]);
  }

  return {
    concurrent_runs: core.batch_size,
    confirm_above_usd: core.confirm_above_usd,
    values,
    prices: manifest?.manifest.prices,
  };
}
