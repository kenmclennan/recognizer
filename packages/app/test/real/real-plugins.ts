import { PluginProtocol } from "@recognizer/core";

export type UnitsFile = {
  units: {
    formulae: { formula: string; command: string }[];
  }[];
};

export type PluginManifestFacts = {
  version: string;
  protocol: number;
  install: string;
};

export type ResolveInput = {
  required: string[];
  which: (command: string) => string | null;
  override: string | null;
  exists: (path: string) => boolean;
  manifest: (path: string) => PluginManifestFacts;
  current: number;
  installLine?: (command: string) => string;
};

export type ResolvedSource = {
  command: string;
  path: string;
  source: "override" | "installed";
};

export type Resolution = {
  folder: string | null;
  sources: ResolvedSource[];
};

export function requiredCommands(units: UnitsFile): string[] {
  return units.units
    .flatMap(({ formulae }) => formulae.map(({ command }) => command))
    .filter(
      (command) =>
        command.startsWith("recognizer-scan-") ||
        command.startsWith("recognizer-sense-"),
    );
}

export function installLineOf(units: UnitsFile, command: string): string {
  const formula = units.units
    .flatMap((unit) => unit.formulae)
    .find((one) => one.command === command)?.formula;

  return `brew install kenmclennan/tap/${formula ?? command}`;
}

export function resolveRealPlugins(input: ResolveInput): Resolution {
  const sources: ResolvedSource[] = [];
  const missing: string[] = [];
  const incompatible: string[] = [];

  for (const command of input.required) {
    const inOverride =
      input.override === null ? null : `${input.override}/${command}`;

    const found =
      inOverride !== null && input.exists(inOverride)
        ? { path: inOverride, source: "override" as const }
        : (() => {
            const path = input.which(command);

            return path === null
              ? null
              : { path, source: "installed" as const };
          })();

    if (found === null) {
      missing.push(
        `${command} is not installed: ${input.installLine?.(command) ?? `brew install kenmclennan/tap/${command}`}`,
      );

      continue;
    }

    const facts = input.manifest(found.path);

    const protocol = new PluginProtocol(input.current);

    if (protocol.judge(facts.protocol) === "unsupported") {
      incompatible.push(
        `${command} ${facts.version} speaks protocol ${facts.protocol}, the app needs ${protocol.supportedRange()}: ${facts.install}`,
      );

      continue;
    }

    sources.push({ command, path: found.path, source: found.source });
  }

  if (missing.length > 0 || incompatible.length > 0) {
    const lines = [
      ...(missing.length > 0
        ? ["Missing plugins for the real-plugin run:", ...missing]
        : []),
      ...(incompatible.length > 0
        ? ["Incompatible plugins for the real-plugin run:", ...incompatible]
        : []),
      ...(sources.length > 0
        ? [
            `Resolved: ${sources
              .map(({ command, source }) => `${command} (${source})`)
              .join(", ")}`,
          ]
        : []),
    ];

    throw new Error(lines.join("\n"));
  }

  return { folder: null, sources };
}

export function headerOf(sources: ResolvedSource[]): string {
  return sources
    .map(({ command, path, source }) => `${command} ${path} ${source}`)
    .join("\n");
}
