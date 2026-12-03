import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  ChooseScannersUseCase,
  DiscoverPluginsUseCase,
  type InstalledPlugin,
  KINDS,
  RepositoryRoot,
  ScanSchemaVersion,
} from "@recognizer/core";
import { ConfigAdapter } from "./adapters/filesystem/config-adapter.js";
import { RepositoryChecksAdapter } from "./adapters/plugins/repository-checks-adapter.js";
import type { Io } from "./cli.js";
import { InputError } from "./errors.js";
import { documentValidators, manifestPorts } from "./manifest-ports.js";

const USAGE = ["usage: recognizer plugins [REPOSITORY] [--json]"];

const UNUSED = "-";

function schemaColumn(plugin: InstalledPlugin): string {
  if (plugin.kind !== "scanner") {
    return "";
  }

  return `schema ${plugin.manifest.scan_schema_version ?? UNUSED}  `;
}

export function schemaMismatchLines(plugins: InstalledPlugin[]): string[] {
  return plugins.flatMap((plugin) => {
    const line = plugin.scanSchemaMessage(
      ScanSchemaVersion.of(documentValidators.facts),
    );

    return line === null ? [] : [line];
  });
}

const ORDER = new Map(KINDS.map((kind, at) => [kind, at]));

export function runPlugins(argv: string[], io: Io): number {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: { json: { type: "boolean" } },
  });

  if (positionals.length > 1) {
    throw new InputError(USAGE);
  }

  const root = resolve(positionals[0] ?? ".");

  try {
    io.readDir(root);
  } catch {
    throw new InputError([`repository is not a directory: ${root}`]);
  }

  const found = new DiscoverPluginsUseCase(manifestPorts(io)).discover();
  const plugins = found.plugins;
  const unreadable = found.unreadable;
  const scanners = plugins.filter((one) => one.kind === "scanner");
  let chosen: ReturnType<ChooseScannersUseCase["choose"]> = null;
  let unreadableConfig: string | null = null;

  try {
    chosen = new ChooseScannersUseCase({
      config: new ConfigAdapter(io, ["scanners"]),
      repository: new RepositoryChecksAdapter(io),
    }).choose(RepositoryRoot.of(root), scanners);
  } catch (error) {
    unreadableConfig = (error as Error).message;
  }
  const sorted = [...plugins].sort(
    (a, b) =>
      (ORDER.get(a.kind) as number) - (ORDER.get(b.kind) as number) ||
      a.name.localeCompare(b.name),
  );
  const usedBy = (plugin: InstalledPlugin): string => {
    if (chosen === null) {
      return UNUSED;
    }

    if (plugin.kind === "scanner") {
      const languages = chosen.get(plugin.name);

      return languages === undefined
        ? UNUSED
        : `scanner for ${languages.join(", ")}`;
    }

    return "registered";
  };

  if (values.json === true) {
    io.stdout(
      `${JSON.stringify(
        sorted.map((plugin) => ({
          kind: plugin.kind,
          name: plugin.name,
          command: plugin.command,
          version: plugin.manifest.version,
          protocol: plugin.manifest.protocol,
          range: plugin.judgement,
          scan_schema_version: plugin.manifest.scan_schema_version ?? null,
          schema_range: plugin.schema,
          used_by: usedBy(plugin),
          install: plugin.manifest.install,
        })),
        null,
        2,
      )}\n`,
    );
  } else if (sorted.length > 0) {
    io.stdout(
      `${sorted
        .map(
          (plugin) =>
            `${plugin.kind}  ${plugin.name}  ${plugin.manifest.version}  protocol ${plugin.manifest.protocol}  ${plugin.judgement}  ${schemaColumn(plugin)}${usedBy(plugin)}`,
        )
        .join("\n")}\n`,
    );
  }

  for (const { command, reason } of unreadable) {
    io.stderr(`${command}: ${reason}\n`);
  }

  const mismatched = schemaMismatchLines(sorted);

  for (const line of mismatched) {
    io.stderr(`${line}\n`);
  }

  if (unreadableConfig !== null) {
    io.stderr(`the config could not be read: ${unreadableConfig}\n`);
  }

  return unreadable.length === 0 &&
    mismatched.length === 0 &&
    unreadableConfig === null
    ? 0
    : 1;
}
