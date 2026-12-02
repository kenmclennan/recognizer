import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";

const here = dirname(fileURLToPath(import.meta.url));

export const REPO = resolve(here, "../../..");
export const BIN = join(REPO, "packages/sensor-structure/dist/bin.js");
export const CLI = join(REPO, "packages/cli/dist/bin.js");
export const TYPESCRIPT_BIN = join(
  REPO,
  "packages/scanners/typescript/dist/bin.js",
);
export const FIXTURE = join(REPO, "fixtures/structure/plugin-parity");
export const HAS_UV = spawnSync("uv", ["--version"]).status === 0;

export const KINDS = [
  "rule-violation",
  "cycle",
  "orphan",
  "private_imports",
  "long_function",
  "complexity",
  "duplication",
];

export interface FindingsFile {
  sensor: { name: string; version: string };
  commit: string;
  settings: Record<string, unknown>;
  inputs: Record<string, string>;
  findings: { id: string; kind: string; principle: string }[];
  unmeasured_parts?: { part: string; reason: string }[];
}

export interface World {
  env: NodeJS.ProcessEnv;
}

function launcher(directory: string, name: string, body: string): string {
  const path = join(directory, name);

  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);

  return path;
}

export function world(): World {
  const directory = makeTempDir("structural-world-");
  const registry = join(directory, "registry");

  mkdirSync(registry);

  const scanners = {
    python: launcher(
      directory,
      "recognizer-scan-python",
      `exec uv run --quiet --project ${REPO}/packages/scanners/python recognizer-scan-python "$@"`,
    ),
    typescript: launcher(
      directory,
      "recognizer-scan-typescript",
      `exec ${process.execPath} ${TYPESCRIPT_BIN} "$@"`,
    ),
  };

  for (const [name, command] of Object.entries(scanners)) {
    writeFileSync(
      join(registry, `scanner-${name}.json`),
      `${JSON.stringify({
        registration_version: 1,
        kind: "scanner",
        name,
        command: [command],
        manifest: [command, "manifest"],
        source: "user",
      })}\n`,
    );
  }

  const shell = launcher(
    directory,
    "shell.sh",
    [
      'case "$2" in',
      '  *"recognizer-check: start"*) echo "recognizer-check: start"; exit 0;;',
      "esac",
      'exec sh -c "$2"',
    ].join("\n"),
  );

  return {
    env: {
      ...process.env,
      SHELL: shell,
      RECOGNIZER_PLUGIN_DIRS: `:${registry}`,
    },
  };
}

export function ensureBuilt(): void {
  if (!existsSync(TYPESCRIPT_BIN)) {
    const build = spawnSync(
      "npm",
      ["run", "build", "-w", "recognizer-scan-typescript"],
      { cwd: REPO, encoding: "utf8" },
    );

    if (build.status !== 0) {
      throw new Error(
        `building the TypeScript scanner failed:\n${build.stdout}\n${build.stderr}`,
      );
    }
  }

  for (const built of [BIN, CLI]) {
    if (!existsSync(built)) {
      throw new Error(`${built} is missing: run npm test so pretest builds it`);
    }
  }
}

export function commitOf(repository: string): string {
  const git = (...args: string[]) =>
    spawnSync("git", ["-C", repository, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
      },
    });

  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "init");

  return git("rev-parse", "HEAD").stdout.trim();
}

export interface Scanned {
  repository: string;
  commit: string;
  core: FindingsFile;
  coreOverlay: OverlayFile;
}

export const REFERENCE = join(
  REPO,
  "fixtures/structure/plugin-parity-reference",
);

export type ReferenceName = "plain" | "long-function-5" | "every-key";

export function reference(name: ReferenceName): {
  findings: Omit<FindingsFile, "commit">;
  overlay: Omit<OverlayFile, "commit">;
} {
  return JSON.parse(readFileSync(join(REFERENCE, `${name}.json`), "utf8"));
}

export function scanned(
  box: World,
  config: string | null = null,
  expected: ReferenceName = "plain",
): Scanned {
  const repository = makeTempDir("structural-repo-");

  cpSync(FIXTURE, repository, { recursive: true });

  if (config !== null) {
    writeFileSync(join(repository, ".recognizer/config.yaml"), config);
  }

  const commit = commitOf(repository);
  const scan = spawnSync(process.execPath, [CLI, "scan", repository], {
    encoding: "utf8",
    env: box.env,
  });

  if (scan.status !== 0) {
    throw new Error(`the scan failed:\n${scan.stdout}\n${scan.stderr}`);
  }

  const held = reference(expected);

  return {
    repository,
    commit,
    coreOverlay: { ...held.overlay, commit },
    core: { ...held.findings, commit },
  };
}

export interface PluginEvent {
  event: string;
  findings?: { id: string; kind: string; summary: string }[];
  overlay?: Record<string, Record<string, number>>;
  [key: string]: unknown;
}

export interface OverlayFile {
  overlay_version: number;
  commit: string;
  modified: boolean;
  producer: { name: string; version: string };
  inputs: Record<string, string>;
  metrics: {
    name: string;
    type: "ratio" | "count" | "number" | "boolean";
    granularity: "module" | "member";
    bad: "high" | "low";
  }[];
  values: Record<string, Record<string, number>>;
}

export interface PluginRun {
  status: number | null;
  stderr: string;
  stdout: string;
  document: FindingsFile | null;
  output: string;
  overlay: OverlayFile | null;
  events: PluginEvent[];
}

const EVENT_PREFIX = "recognizer-event ";

function envFor(
  base: NodeJS.ProcessEnv,
  protocol: string | null,
): NodeJS.ProcessEnv {
  const env = { ...base };

  if (protocol === null) {
    delete env.RECOGNIZER_PROTOCOL;
  } else {
    env.RECOGNIZER_PROTOCOL = protocol;
  }

  return env;
}

export function sense(
  box: World,
  at: Scanned,
  settings: Record<string, unknown> | null = null,
  rawSettings: string | null = null,
  protocol: string | null = null,
): PluginRun {
  const output = join(makeTempDir("structural-out-"), "structural.json");
  const given =
    rawSettings ?? (settings === null ? null : JSON.stringify(settings));
  const result = spawnSync(
    process.execPath,
    [
      BIN,
      "run",
      "--repository",
      at.repository,
      "--commit",
      at.commit,
      "--output",
      output,
      ...(given === null ? [] : ["--settings", given]),
    ],
    { encoding: "utf8", env: envFor(box.env, protocol) },
  );
  const overlayFile = join(
    at.repository,
    ".recognizer/cache/overlays/structure.json",
  );

  return {
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
    output,
    document: existsSync(output)
      ? JSON.parse(readFileSync(output, "utf8"))
      : null,
    overlay: existsSync(overlayFile)
      ? JSON.parse(readFileSync(overlayFile, "utf8"))
      : null,
    events: result.stderr
      .split("\n")
      .filter((line) => line.startsWith(EVENT_PREFIX))
      .map((line) => JSON.parse(line.slice(EVENT_PREFIX.length))),
  };
}
