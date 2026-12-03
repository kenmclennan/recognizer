import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { onTestFinished, vi } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { writersIn } from "../../../tools/scripts/service-scratch-teardown.mjs";
import { stopProcessesSync } from "../../../tools/scripts/stop-processes-sync.mjs";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import {
  registerShim,
  registryFolderFor,
} from "../../cli/test/plugin-registry-shim";
import {
  appSources,
  type Bridge,
  bindBridge,
  bridge,
  cleanups,
  createBridge,
  type Line,
  recordingView,
} from "./app-harness";

export * from "./app-harness";

export const REPO = join(__dirname, "../../..");
export const BIN = join(REPO, "packages/cli/dist/bin.js");

const MANIFEST_EXAMPLE = join(
  REPO,
  "schema/manifest-examples/valid/sensor-crap.json",
);
const SYSTEM_DIRECTORIES = ["/usr/bin", "/bin"];
const TOOLS = ["uv", "git", "cargo", "rustc"];

let toolDirectory: string | undefined;

function located(name: string): string {
  const result = spawnSync("which", [name], { encoding: "utf8" });

  return result.status === 0 ? result.stdout.trim() : "";
}

function tools(): string {
  if (toolDirectory !== undefined) {
    return toolDirectory;
  }

  const directory = makeTempDir("recognizer-isolated-tools-");
  const wanted: [string, string][] = [
    ["node", process.execPath],
    ...TOOLS.map((name): [string, string] => [name, located(name)]),
  ];

  for (const [name, target] of wanted) {
    if (target !== "" && !existsSync(join(directory, name))) {
      symlinkSync(target, join(directory, name));
    }
  }

  toolDirectory = directory;

  return directory;
}

export function isolatedPath(...directories: string[]): string {
  return [...directories, tools(), ...SYSTEM_DIRECTORIES].join(":");
}

export class Serve {
  readonly lines: Line[] = [];
  readonly started: Line[] = [];
  readonly child: ChildProcess;
  private nextId = 1;
  private stopped = false;
  private readonly pending = new Map<number, (line: Line) => void>();
  private readonly waiters: (() => void)[] = [];

  readonly scratch = makeTempDir("recognizer-serve-tmp-");

  running(): boolean {
    return this.child.exitCode === null && this.child.signalCode === null;
  }

  constructor(path: string) {
    this.child = spawn(process.execPath, [BIN, "serve"], {
      env: {
        ...process.env,
        PATH: isolatedPath(path),
        RECOGNIZER_PLUGIN_DIRS: `:${registryFolderFor(path)}`,
        TMPDIR: this.scratch,
      },
      stdio: ["pipe", "pipe", "pipe"],
      detached: true,
    });
    this.child.stderr?.resume();
    this.child.stdin?.on("error", () => {});
    createInterface({ input: this.child.stdout as NodeJS.ReadableStream }).on(
      "line",
      (text) => {
        const line = JSON.parse(text) as Line;

        this.lines.push(line);

        if (typeof line.id === "number") {
          this.pending.get(line.id)?.(line);
          this.pending.delete(line.id);
        } else {
          for (const sink of this.sinks) {
            for (const handler of sink.listeners.get("core-event") ?? []) {
              handler({ payload: line });
            }
          }
        }

        for (const wake of this.waiters.splice(0)) {
          wake();
        }
      },
    );
  }

  readonly sinks = new Set<Bridge>();

  attach(target: Bridge): void {
    this.sinks.add(target);
  }

  detach(target: Bridge): void {
    this.sinks.delete(target);
  }

  call(op: string, args: Record<string, unknown>): Promise<Line> {
    if (this.stopped) {
      return Promise.reject(new Error(`service stopped: ${op} refused`));
    }

    const id = this.nextId++;

    if (op === "scan.start") {
      this.started.push(args);
    }

    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.child.stdin?.write(`${JSON.stringify({ id, op, args })}\n`);
    });
  }

  signal(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      setTimeout(resolve, ms);
    });
  }

  stop(): void {
    this.stopped = true;
    this.child.stdin?.end();
    this.killGroup("SIGTERM");

    const remove = () => {
      this.killGroup("SIGKILL");
      rmSync(this.scratch, { recursive: true, force: true, maxRetries: 5 });
    };

    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.once("exit", remove);
    } else {
      remove();
    }
  }

  stopAtWorkerExit(): void {
    if (this.child.pid === undefined || !this.running()) {
      return;
    }

    this.stopped = true;
    stopProcessesSync([this.child.pid, ...writersIn(this.scratch)], {
      graceMs: scaledTimeout(15_000),
    });
    rmSync(this.scratch, { recursive: true, force: true, maxRetries: 5 });
  }

  private killGroup(signal: "SIGTERM" | "SIGKILL"): void {
    for (const pid of writersIn(this.scratch)) {
      try {
        process.kill(pid, signal);
      } catch {}
    }

    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill(signal);
    }
  }
}

export function launcher(directory: string, name: string, body: string): void {
  const path = join(directory, name);

  const bound = `[ -n "$RECOGNIZER_SHIM_BOUNDED" ] || RECOGNIZER_SHIM_BOUNDED=1 exec perl -e 'alarm shift; exec @ARGV' "\${RECOGNIZER_SHIM_LIFETIME:-1800}" /bin/sh "$0" "$@"`;

  writeFileSync(path, `#!/bin/sh\n${bound}\n${body}\n`);
  chmodSync(path, 0o755);
  registerShim(path);
}

const DISPLAYS: Record<string, string> = {
  crap: "C.R.A.P.",
  mutation: "Mutation",
  structure: "Structural analysis",
};

function manifestOf(name: string, runsTests: boolean): string {
  const base = JSON.parse(readFileSync(MANIFEST_EXAMPLE, "utf8"));

  delete base.suite_keys;
  delete base.placeholders;
  delete base.log_path;

  return JSON.stringify({
    ...base,
    name,
    display: DISPLAYS[name] ?? name,
    runs_tests: runsTests,
    ...(runsTests ? { planned_work: { verb: "mutate" } } : {}),
    install: `brew install ${name}`,
    settings: [],
  });
}

const STAMP = [
  `const { createHash } = require("node:crypto");`,
  `const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");`,
  `const { dirname, join } = require("node:path");`,
  `const [repository, commit, output, name] = process.argv.slice(2);`,
  `const hash = (path) => createHash("sha256").update(readFileSync(join(repository, path))).digest("hex");`,
  `const tests = ["api/tests/a.test.ts"];`,
  `const lines = tests.map((path) => path + "\\t" + hash(path) + "\\n").join("");`,
  `const document = {`,
  `  findings_version: 2,`,
  `  sensor: { name, version: "1" },`,
  `  commit,`,
  `  modified: false,`,
  `  settings: {},`,
  `  findings: [],`,
  `  inputs: { "api/src/a.ts": hash("api/src/a.ts") },`,
  `  tests: createHash("sha256").update(lines).digest("hex"),`,
  `};`,
  `mkdirSync(dirname(output), { recursive: true });`,
  `writeFileSync(output, JSON.stringify(document));`,
].join("\n");

function writeLaunchers(directory: string, gates: string): void {
  const stamp = join(directory, "stamp.cjs");

  writeFileSync(stamp, STAMP);
  launcher(
    directory,
    "recognizer-scan-typescript",
    [
      `case "$1" in`,
      `run)`,
      `  name=$(basename "$2")`,
      `  if [ -e ${gates}/$name.hold ]; then`,
      `    echo $$ > ${gates}/$name.pid`,
      `    trap 'exit 143' TERM`,
      `    while [ -e ${gates}/$name.hold ]; do sleep 0.1; done`,
      `  fi`,
      `  exec node ${REPO}/packages/scanners/typescript/dist/bin.js "$@";;`,
      `*) exec node ${REPO}/packages/scanners/typescript/dist/bin.js "$@";;`,
      `esac`,
    ].join("\n"),
  );
  launcher(
    directory,
    "gh",
    `[ -e ${gates}/gh.json ] || exit 127\ncat ${gates}/gh.json`,
  );

  for (const [name, runsTests] of [
    ["structure", false],
    ["crap", false],
    ["mutation", true],
  ] as const) {
    const manifest = join(directory, `${name}.manifest.json`);

    writeFileSync(manifest, manifestOf(name, runsTests));
    launcher(
      directory,
      `recognizer-sense-${name}`,
      [
        `case "$1" in`,
        `manifest) cat ${manifest};;`,
        `check)`,
        `  case "$*" in`,
        `    *--work*) echo '{"gaps":[],"work":{"unit":"functions","to_perform":3,"reusable":0}}';;`,
        `    *) echo '{"gaps":[]}';;`,
        `  esac;;`,
        `run)`,
        `  shift`,
        `  commit=""; out=""; repo=""`,
        `  while [ $# -gt 0 ]; do`,
        `    case "$1" in --commit) commit="$2";; --output) out="$2";; --repository) repo="$2";; esac`,
        `    shift`,
        `  done`,
        `  mkdir -p "$(dirname "$out")"`,
        `  if [ -e ${gates}/$(basename "$repo").stamped ]; then`,
        `    node ${stamp} "$repo" "$commit" "$out" ${name}`,
        `  else`,
        `    printf '{"findings_version":1,"sensor":{"name":"${name}","version":"1"},"commit":"%s","modified":false,"settings":{},"findings":[]}' "$commit" > "$out"`,
        `  fi;;`,
        `esac`,
      ].join("\n"),
    );
  }
}

let sharedDirectories: { launchers: string; gates: string } | undefined;
let sharedService: Serve | undefined;

function sharedSetup(): { launchers: string; gates: string } {
  if (sharedDirectories === undefined) {
    const launchers = makeTempDir("app-shared-launchers-");
    const gates = makeTempDir("app-shared-gates-");

    writeLaunchers(launchers, gates);
    sharedDirectories = { launchers, gates };
  }

  return sharedDirectories;
}

export function sharedGates(): string {
  return sharedSetup().gates;
}

async function running(serve: Serve, repository: string): Promise<boolean> {
  const answer = await serve.call("scan.status", { repository });

  return (answer.ok as { running?: boolean } | null)?.running === true;
}

async function settle(serve: Serve): Promise<void> {
  const gates = sharedGates();

  rmSync(join(gates, "gh.json"), { force: true });

  const repositories = new Set(
    serve.started.splice(0).map((args) => String(args.repository)),
  );

  for (const repository of repositories) {
    const name = basename(repository);

    rmSync(join(gates, `${name}.hold`), { force: true });

    if (serve.running()) {
      await serve.call("scan.stop", { repository, owner: "any" });

      const limit = performance.now() + scaledTimeout(30_000);

      while (await running(serve, repository)) {
        if (performance.now() > limit) {
          throw new Error(`a scan of ${name} would not stop`);
        }

        await serve.signal(50);
      }
    }
  }
}

export async function sharedServe(): Promise<Serve> {
  if (sharedService === undefined || !sharedService.running()) {
    sharedService = new Serve(sharedSetup().launchers);
  }

  const serve = sharedService;

  onTestFinished(() => settle(serve), scaledTimeout(120_000));

  return serve;
}

let exitHookRegistered = false;

export function closeSharedServiceAtWorkerExit(): void {
  if (exitHookRegistered) {
    return;
  }

  exitHookRegistered = true;

  process.once("exit", () => {
    const service = sharedService;

    sharedService = undefined;
    service?.stopAtWorkerExit();
  });
}

export function git(repository: string, ...args: string[]): void {
  const result = spawnSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: repository, encoding: "utf8" },
  );

  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  }
}

export type AppRootOptions = {
  stamped?: boolean;
  config?: string;
  hold?: boolean;
  pulls?: unknown[];
  own?: boolean;
  launchers?: Record<string, string>;
  folderKnown?: boolean;
  plugins?: string;
  repositoryFiles?: Record<string, string>;
  ticked?: string[];
  sensors?: boolean;
};

export type RootService = Pick<
  Serve,
  "lines" | "started" | "child" | "scratch" | "call"
> & { signal(ms: number): Promise<void> };

function rootService(serve: Serve): { handle: RootService; dispose(): void } {
  let disposed = false;

  return {
    handle: {
      lines: serve.lines,
      started: serve.started,
      child: serve.child,
      scratch: serve.scratch,
      call: (op, args) => serve.call(op, args),
      signal: (ms) =>
        disposed
          ? Promise.reject(
              new Error("the app root is disposed: signal refused"),
            )
          : serve.signal(ms),
    },
    dispose: () => {
      disposed = true;
    },
  };
}

export async function appRoot(options: AppRootOptions = {}) {
  const unreadable = makeTempDir("app-root-unreadable-");
  const repository = makeTempDir("app-root-repository-");
  const stamped = options.stamped ?? false;

  chmodSync(unreadable, 0o000);
  mkdirSync(join(repository, ".recognizer"), { recursive: true });
  if (options.repositoryFiles === undefined) {
    mkdirSync(join(repository, "api", "src"), { recursive: true });
    writeFileSync(
      join(repository, "api", "src", "a.ts"),
      "export const a = 1;\n",
    );
    mkdirSync(join(repository, "api", "tests"), { recursive: true });
    writeFileSync(
      join(repository, "api", "tests", "a.test.ts"),
      "export const t = 1;\n",
    );
    writeFileSync(
      join(repository, "package.json"),
      JSON.stringify({ private: true, workspaces: ["api"] }),
    );
    writeFileSync(
      join(repository, "api", "package.json"),
      JSON.stringify({ name: "@sample/api", type: "module" }),
    );
    writeFileSync(
      join(repository, "api", "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "Node16", moduleResolution: "Node16" },
        include: ["src"],
      }),
    );
    writeFileSync(
      join(repository, ".recognizer", "config.yaml"),
      options.config ?? "sensors:\n  crap: {}\n  mutation: {}\n",
    );
  }

  writeFileSync(
    join(repository, ".gitignore"),
    ".recognizer/cache/\nnode_modules/\n",
  );
  for (const [path, text] of Object.entries(options.repositoryFiles ?? {})) {
    mkdirSync(dirname(join(repository, path)), { recursive: true });
    writeFileSync(join(repository, path), text);
  }

  git(repository, "init", "-q");
  git(repository, "add", ".");
  git(repository, "commit", "-q", "-m", "initial");

  const name = basename(repository);
  const own = (options.own ?? false) || options.plugins !== undefined;
  const plugins =
    options.plugins ??
    (own ? makeTempDir("app-root-plugins-") : join(sharedSetup().launchers));
  const gates = own ? makeTempDir("app-root-gates-") : sharedGates();

  if (options.plugins !== undefined) {
    for (const entry of readdirSync(plugins)) {
      registerShim(join(plugins, entry));
    }
  } else if (own) {
    writeLaunchers(plugins, gates);

    for (const [launcherName, body] of Object.entries(
      options.launchers ?? {},
    )) {
      launcher(plugins, launcherName, body);
    }
  }

  if (stamped) {
    writeFileSync(join(gates, `${name}.stamped`), "");
  }

  if (options.hold) {
    writeFileSync(join(gates, `${name}.hold`), "");
  }

  if (options.pulls) {
    writeFileSync(join(gates, "gh.json"), JSON.stringify(options.pulls));
  }

  const path = isolatedPath(unreadable, plugins);
  const serve = own ? new Serve(plugins) : await sharedServe();
  const { handle: service, dispose } = rootService(serve);
  const finish = () => {
    chmodSync(unreadable, 0o755);
    rmSync(unreadable, { recursive: true, force: true });

    for (const suffix of ["stamped", "hold", "pid"]) {
      rmSync(join(gates, `${name}.${suffix}`), { force: true });
    }
  };

  const rootBridge = createBridge();
  const adopted = { count: 0 };

  serve.attach(rootBridge);

  if (own) {
    cleanups.push(() => {
      dispose();
      serve.stop();
      finish();
      bindBridge(bridge);
    });
  } else {
    onTestFinished(() => {
      dispose();
      finish();
      serve.detach(rootBridge);
      bindBridge(bridge);
    });
  }

  const folder = { known: options.folderKnown ?? true };

  rootBridge.invoke = async (command, args = {}) => {
    switch (command) {
      case "core_call": {
        const request = { ...(args.args as Record<string, unknown>) };

        delete request.repository;

        return service.call(
          String(args.op),
          folder.known ? { ...request, repository } : request,
        );
      }
      case "window_folder":
        return folder.known ? repository : null;
      case "adopt_scan": {
        const adopt = () =>
          service.call("changes.adopt", { repository, window: "w-1" });
        let reply = await adopt();

        if (reply.error === "no scan is waiting to be adopted") {
          await service.call("changes.take", { repository, window: "w-1" });
          reply = await adopt();
        }

        adopted.count += 1;

        return reply.ok ?? { branch: "main", commit: "abc" };
      }
      case "read_scan_ticks":
        return {
          describe: false,
          sensors: options.sensors ?? false,
          ticked: options.ticked ?? ["crap", "mutation"],
          remembered: true,
          suites: {},
          folds: [],
        };
      default:
        return undefined;
    }
  };

  bindBridge(rootBridge);
  vi.resetModules();

  const { composeApp, RealAppTimers } = await import("../src/app-root");
  const sources = await appSources();
  const view = recordingView(sources.editor);
  const app = composeApp(view, sources, new RealAppTimers());

  const assignFolder = () => {
    folder.known = true;

    for (const handler of rootBridge.listeners.get("folder-assigned") ?? []) {
      handler({ payload: null });
    }
  };

  return {
    app,
    view,
    bridge: rootBridge,
    assignFolder,
    service,
    adoptions: () => adopted.count,
    repository,
    path,
    plugins,
    gates,
    testFile: join(repository, "api", "tests", "a.test.ts"),
    sourceFile: join(repository, "api", "src", "a.ts"),
  };
}
