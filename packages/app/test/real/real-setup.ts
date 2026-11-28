import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import {
  headerOf,
  installLineOf,
  type ResolvedSource,
  requiredCommands,
  resolveRealPlugins,
  type UnitsFile,
} from "./real-plugins";

const REPO = join(__dirname, "../../../..");

export const PLUGIN_FOLDER_ENV = "RECOGNIZER_REAL_PLUGIN_FOLDER";

function which(command: string): string | null {
  const result = spawnSync("which", [command], { encoding: "utf8" });

  return result.status === 0 ? result.stdout.trim() : null;
}

function manifestOf(path: string) {
  const result = spawnSync(path, ["manifest"], { encoding: "utf8" });

  if (result.status !== 0) {
    throw new Error(`${path} manifest exited ${result.status}`);
  }

  const parsed = JSON.parse(result.stdout) as {
    version: string;
    protocol: number;
    install: string;
  };

  return {
    version: parsed.version,
    protocol: parsed.protocol,
    install: parsed.install,
  };
}

export default function setup(): void {
  const units = JSON.parse(
    readFileSync(join(REPO, "tools/packaging/units.json"), "utf8"),
  ) as UnitsFile;

  const current = (
    JSON.parse(readFileSync(join(REPO, "schema/protocol.json"), "utf8")) as {
      protocol: number;
    }
  ).protocol;

  const override = process.env.RECOGNIZER_REAL_PLUGIN_DIR ?? null;

  let sources: ResolvedSource[];

  try {
    ({ sources } = resolveRealPlugins({
      required: requiredCommands(units),
      which,
      override,
      exists: existsSync,
      manifest: manifestOf,
      current,
      installLine: (command) => installLineOf(units, command),
    }));
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  }

  const folder = makeTempDir("recognizer-real-plugins-");

  for (const { command, path } of sources) {
    symlinkSync(path, join(folder, command));
  }

  process.env[PLUGIN_FOLDER_ENV] = folder;
  process.stdout.write(`${headerOf(sources)}\n`);
}
