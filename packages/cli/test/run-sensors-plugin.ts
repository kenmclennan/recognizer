import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type FindingsRepository,
  type PhaseRecorder,
  type PluginEvent,
  type Repository,
  RepositoryRoot,
  type RunEntry,
  type RunScope,
  RunSensorsUseCase,
  type ScanSink,
  type SensorRunPorts,
  SensorRunService,
} from "@recognizer/core";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { FindingsAdapter } from "../src/adapters/filesystem/findings-adapter.js";
import { SensorsAdapter } from "../src/adapters/plugins/sensors-adapter.js";
import { ClockAdapter } from "../src/adapters/system/clock-adapter.js";
import { type Io, nodeIo } from "../src/cli.js";
import { createPluginLimits } from "../src/plugin-run.js";

export const COMMIT = "abc123";

export function manifestOf(extra: Record<string, unknown> = {}) {
  return {
    kind: "sensor",
    name: "quick",
    display: "Quick",
    version: "1",
    protocol: 7,
    install: "brew install --cask kenmclennan/tap/recognizer",
    check: false,
    long_running: true,
    units: ["functions"],
    settings: [],
    metrics: [],
    findings: [],
    runs_tests: false,
    scoped: false,
    ...extra,
  };
}

export function pluginFile(
  root: string,
  body: string,
  manifest = manifestOf(),
): string {
  const file = join(root, `plugin-${Math.random().toString(36).slice(2)}.cjs`);

  writeFileSync(
    file,
    `const [verb, ...rest] = process.argv.slice(2);
if (verb === "manifest") {
  process.stdout.write(${JSON.stringify(JSON.stringify(manifest))} + "\\n");
  process.exit(0);
}
const [commit, output] = rest;
${body}
`,
  );

  return file;
}

export function pluginCommand(file: string): string[] {
  return [process.execPath, file, "run", "{commit}", "{output}"];
}

export function manifestCommand(file: string): string[] {
  return [process.execPath, file, "manifest"];
}

export function setup() {
  const root = makeTempDir("run-sensors-");
  const messages: string[] = [];
  const io = { ...nodeIo(), stderr: (text: string) => messages.push(text) };

  return { root, io, messages };
}

export const event = (value: Record<string, unknown>) =>
  `process.stderr.write("recognizer-event " + ${JSON.stringify(JSON.stringify(value))} + "\\n");`;

export function stagingOnly(io: Io): FindingsRepository {
  const real = new FindingsAdapter(io);
  const partial: Partial<FindingsRepository> = {
    stage: () => undefined,
    settle: () => "replaced",
    promote: (root, scope, name, commit) =>
      real.promote(root, scope, name, commit),
    conclude: (root, scope, name, commit) =>
      real.conclude(root, scope, name, commit),
    findingsPath: (root, sensor, scope) =>
      real.findingsPath(root, sensor, scope),
    readDocument: (root, sensor) => real.readDocument(root, sensor),
    save: (root, document) => real.save(root, document),
  };

  return partial as FindingsRepository;
}

export interface SenseInput {
  io: Io;
  root: string;
  selected: {
    name: string;
    command: string[];
    runsTests?: boolean;
    manifest?: string[];
    modules?: number;
  }[];
  commit: string;
  repository: Repository;
  findings: FindingsRepository;
  scope?: RunScope;
  modified?: boolean | null;
  limits?: ReturnType<typeof createPluginLimits>;
  onStart?: (name: string) => void;
  onEntry?: (entry: RunEntry) => void;
  onEvent?: (name: string, event: PluginEvent) => void;
}

export async function senseWith(input: SenseInput): Promise<RunEntry[]> {
  const { io, root } = input;
  const entries: RunEntry[] = [];
  const sink: ScanSink = {
    stopped: false,
    emit: (event) => {
      if (event.type === "start") {
        input.onStart?.(event.name);
      }

      if (event.type === "plugin") {
        input.onEvent?.(event.name, event.data as unknown as PluginEvent);
      }
    },
    say: (stream, text) => {
      if (stream === "stderr") {
        io.stderr(text);
      }
    },
    human: () => {},
    flush: async () => {},
  };
  const recorder = {
    start: () => ({ duration_ms: 0 }),
    timed: () => {},
    entry: (_phase: unknown, entry: RunEntry) => {
      entries.push(entry);
      input.onEntry?.(entry);
    },
  } as unknown as PhaseRecorder;
  const sized = input.selected.find((one) => one.modules !== undefined);
  const ports = {
    sensors: new SensorsAdapter(io, input.findings),
    findings: input.findings,
    clock: new ClockAdapter(io),
  } as unknown as SensorRunPorts;

  await new RunSensorsUseCase(new SensorRunService(ports)).run({
    root: RepositoryRoot.of(root),
    selected: input.selected.map((one) => ({
      name: one.name,
      command: one.command,
      runsTests: one.runsTests ?? false,
      scoped: one.modules !== undefined,
      ...(one.manifest === undefined ? {} : { manifest: one.manifest }),
    })),
    scope:
      sized === undefined
        ? undefined
        : {
            file: "scope.json",
            names: Array.from({ length: sized.modules as number }, (_, i) =>
              String(i),
            ),
          },
    commit: input.commit,
    runScope: input.scope ?? { kind: "working-tree" },
    modified: input.modified ?? true,
    repository: input.repository,
    limits: (input.limits ?? createPluginLimits(io, root)) as never,
    sink,
    recorder,
  });

  return entries;
}
