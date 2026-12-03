import { createHash } from "node:crypto";
import { vi } from "vitest";
import { CompositionRoot } from "../../cli/src/composition-root";
import { HistoryOps } from "../../cli/src/serve/history-ops";
import {
  FilesScanCache,
  FilesWorkTree,
  type Gate,
  type Program,
  type Line as ServeLine,
  sensorManifest,
  sensorProgram,
  serveRoot,
  typescriptScanner,
} from "../../cli/test/support/index";
import { findingEntries } from "../../sensor-structure/src/sentences";
import type { StoredTicks } from "../src/scan-port";
import {
  appSources,
  bindBridge,
  bridge,
  cleanups,
  createBridge,
  type Line,
  type RecordingView,
  recordingView,
} from "./app-harness";

export const REPOSITORY = "/app-root-repository";

export type DeliveryKind = "run" | "outcome" | "state";

export type InProcessRootOptions = {
  stamped?: boolean;
  alignedWallClock?: boolean;
  config?: string;
  folderKnown?: boolean;
  files?: Record<string, string | ((commit: string) => string)>;
  programs?: Record<string, Program>;
  origin?: { branch: string; commit: string };
  failing?: string[];
  failFirst?: string[];
  rejects?: Record<string, string>;
  replies?: Record<string, unknown>;
  holds?: Record<string, Gate>;
  ticks?: Record<string, unknown>;
  describing?: {
    batchSize: number;
    confirmAboveUsd: number;
  };
  uncommitted?: boolean;
  held?: DeliveryKind[];
  polls?: NonNullable<Parameters<typeof serveRoot>[0]>["polls"];
  record?: (
    command: string,
    args: Record<string, unknown>,
    reply: unknown,
    lines: readonly Line[],
  ) => void;
};

const FIXED_TICKS: StoredTicks = {
  describe: false,
  sensors: false,
  ticked: ["crap", "mutation"],
  remembered: true,
  suites: {},
  folds: [],
};

export const STRUCTURE_DESCRIPTION =
  "Finds rule violations, cycles, orphans, private imports, long and complex functions and duplicated code from the scan.";

const DEFAULT_CONFIG = "sensors:\n  crap: {}\n  mutation: {}\n";

function sha256(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}

export function appSensor(
  name: string,
  runsTests: boolean,
  stamped: boolean,
  hashOf: (path: string) => string,
): Program {
  const base = sensorProgram(name);

  return (call) => {
    const [verb] = call.args;
    const done = { started: true, status: 0, stderr: "" };

    if (verb === "manifest") {
      const manifest = JSON.parse(sensorManifest(name));

      manifest.display =
        name === "crap"
          ? "C.R.A.P."
          : name === "structure"
            ? "Structural analysis"
            : "Mutation";
      manifest.runs_tests = runsTests;

      if (name === "structure") {
        delete manifest.expansion;
        manifest.description = STRUCTURE_DESCRIPTION;
        manifest.findings = findingEntries();
      }

      if (runsTests) {
        manifest.planned_work = { verb: "mutate" };
      }

      return { ...done, stdout: JSON.stringify(manifest) };
    }

    if (verb === "check") {
      return {
        ...done,
        stdout: call.args.includes("--work")
          ? '{"gaps":[],"work":{"unit":"functions","to_perform":3,"reusable":0}}'
          : '{"gaps":[]}',
      };
    }

    if (verb === "run" && stamped) {
      const at = (flag: string) => call.args[call.args.indexOf(flag) + 1] ?? "";
      const tests = `api/tests/a.test.ts\t${hashOf("api/tests/a.test.ts")}\n`;

      call.files.writeFile(
        at("--output"),
        JSON.stringify({
          findings_version: 2,
          sensor: { name, version: "1" },
          commit: at("--commit"),
          modified: false,
          settings: {},
          findings: [],
          inputs: { "api/src/a.ts": hashOf("api/src/a.ts") },
          tests: sha256(tests),
        }),
      );

      return { ...done, stdout: "" };
    }

    return base(call);
  };
}

function pollsFromEnvironment(): InProcessRootOptions["polls"] {
  const milliseconds = Number(process.env.RECOGNIZER_APP_TEST_POLL_MS);

  return Number.isInteger(milliseconds) && milliseconds > 0
    ? { activeMs: milliseconds, idleMs: milliseconds }
    : undefined;
}

export async function inProcessAppRoot(options: InProcessRootOptions = {}) {
  const stamped = options.stamped ?? false;
  const hashOf = (path: string): string =>
    sha256(root.io.files.readBytes(`${REPOSITORY}/${path}`));
  const configText = options.config ?? DEFAULT_CONFIG;
  const registers = (name: string) =>
    new RegExp(`^\\s+${name}:`, "m").test(configText);
  const givenStructure =
    ".recognizer/cache/findings/structure.json" in (options.files ?? {});
  const structureProgram = (): Record<string, Program> => {
    const sensor = appSensor("structure", false, stamped, hashOf);

    return {
      "recognizer-sense-structure": (call) => {
        const stored = `${REPOSITORY}/.recognizer/cache/findings/structure.json`;

        if (
          call.args[0] !== "run" ||
          !givenStructure ||
          !root.io.files.exists(stored)
        ) {
          return sensor(call);
        }

        const output = call.args[call.args.indexOf("--output") + 1] ?? "";

        call.files.writeFile(
          output,
          root.io.files.readBytes(stored).toString(),
        );

        return { started: true, status: 0, stderr: "", stdout: "" };
      },
    };
  };
  let history: HistoryOps | undefined;
  const root = serveRoot({
    polls: options.polls ?? pollsFromEnvironment(),
    history: (op, args) =>
      op.startsWith("changes.") && history !== undefined
        ? history.run(op, args)
        : Promise.resolve(op.startsWith("history.") ? undefined : null),
    programs: {
      "recognizer-scan-typescript": typescriptScanner(),
      ...structureProgram(),
      ...(registers("crap")
        ? {
            "recognizer-sense-crap": appSensor("crap", false, stamped, hashOf),
          }
        : {}),
      ...(registers("mutation")
        ? {
            "recognizer-sense-mutation": appSensor(
              "mutation",
              true,
              stamped,
              hashOf,
            ),
          }
        : {}),
      ...options.programs,
    },
  });
  const files = root.io.files;

  history = new HistoryOps(root.io, {
    ...new CompositionRoot().scanWindows(),
    cache: new FilesScanCache(files),
    workTree: new FilesWorkTree(files),
  });

  files.writeFile(`${REPOSITORY}/api/src/a.ts`, "export const a = 1;\n");
  files.writeFile(`${REPOSITORY}/api/tests/a.test.ts`, "export const t = 1;\n");
  files.writeFile(
    `${REPOSITORY}/package.json`,
    JSON.stringify({ private: true, workspaces: ["api"] }),
  );
  files.writeFile(
    `${REPOSITORY}/api/package.json`,
    JSON.stringify({ name: "@sample/api", type: "module" }),
  );
  files.writeFile(`${REPOSITORY}/.recognizer/config.yaml`, configText);
  files.writeFile(
    `${REPOSITORY}/.gitignore`,
    ".recognizer/cache/\nnode_modules/\n",
  );

  const written = (path: string) =>
    path.startsWith("/") ? path : `${REPOSITORY}/${path}`;
  const given = Object.entries(options.files ?? {});

  for (const [path, text] of given) {
    if (typeof text === "string") {
      files.writeFile(written(path), text);
    }
  }

  const head = options.uncommitted
    ? ""
    : root.repositories.commitAll(REPOSITORY, "initial");

  for (const [path, text] of given) {
    if (typeof text !== "string") {
      files.writeFile(written(path), text(head));
    }
  }

  const started: Line[] = [];
  const batches: number[] = [];
  let forwarded = 0;
  let delivered = 0;

  const rootBridge = createBridge();
  const staleCalls: string[] = [];
  let disposed = false;

  const syncWallClock = () => {
    if (disposed) {
      return;
    }

    if (options.alignedWallClock === true) {
      vi.setSystemTime(root.io.timers.now());
    }
  };

  if (options.alignedWallClock === true) {
    vi.useFakeTimers({ toFake: ["Date"] });
    syncWallClock();
  }

  const holding = new Set<DeliveryKind>(options.held ?? []);
  const queued: ServeLine[] = [];

  const kindOf = (line: ServeLine): DeliveryKind | null =>
    "outcome" in line
      ? "outcome"
      : "run" in line
        ? "run"
        : "state" in line
          ? "state"
          : null;

  const dispatch = (line: ServeLine) => {
    delivered += 1;

    for (const handler of rootBridge.listeners.get("core-event") ?? []) {
      handler({ payload: line });
    }
  };

  const discardedRuns = new Set<string>();

  const superseded = (line: ServeLine): boolean => {
    const id = (line as { run?: { run_id?: string } | null }).run?.run_id;

    return id !== undefined && discardedRuns.has(id);
  };

  const markedRun = (): string | null => {
    const path = `${REPOSITORY}/.recognizer/cache/scan-running.json`;

    if (!files.exists(path)) {
      return null;
    }

    return (JSON.parse(files.readFile(path)) as { run_id: string }).run_id;
  };

  const flush = () => {
    syncWallClock();

    const before = delivered;

    for (; forwarded < root.lines.length; forwarded += 1) {
      const line = root.lines[forwarded] as ServeLine;

      if (typeof line.id === "number") {
        continue;
      }

      const kind = kindOf(line);

      if (superseded(line)) {
        continue;
      }

      if (kind !== null && holding.has(kind)) {
        queued.push(line);
      } else {
        dispatch(line);
      }
    }

    if (delivered > before) {
      batches.push(delivered);
    }
  };

  const waitCalls: { ms: number; resolve: () => void; open: boolean }[] = [];

  const waits = {
    requested: () => waitCalls.map((call) => call.ms),
    pending: () => waitCalls.filter((call) => call.open).length,
    expire: () => {
      for (const call of waitCalls) {
        if (call.open) {
          call.open = false;
          call.resolve();
        }
      }
    },
  };

  const delivery = {
    hold: (kind: DeliveryKind) => {
      holding.add(kind);

      return {
        release: (
          keep: (line: ServeLine) => boolean = () => true,
          times = 1,
        ) => {
          holding.delete(kind);

          for (const line of queued.splice(0)) {
            const held = kindOf(line);

            if (held !== null && holding.has(held)) {
              queued.push(line);
            } else if (held !== kind || keep(line)) {
              for (
                let again = 0;
                again < (held === kind ? times : 1);
                again += 1
              ) {
                dispatch(line);
              }
            }
          }
        },
      };
    },
    discard: (kind: DeliveryKind) => {
      holding.delete(kind);

      if (kind === "run") {
        const marked = markedRun();

        if (marked !== null) {
          discardedRuns.add(marked);
        }
      }

      for (let at = queued.length - 1; at >= 0; at -= 1) {
        if (kindOf(queued[at] as ServeLine) === kind) {
          queued.splice(at, 1);
        }
      }
    },
  };

  const service = {
    started,
    call: async (op: string, args: Record<string, unknown>) => {
      if (op === "scan.start") {
        started.push(args);
      }

      const reply = await root.call(op, args);

      flush();

      return reply as Line;
    },
    signal: async (ms: number) => {
      if (disposed) {
        throw new Error("the in-process root is disposed: signal refused");
      }

      await root.advance(ms);
      flush();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
  };

  cleanups.push(() => {
    disposed = true;
    rootBridge.listeners.clear();
    bindBridge(bridge);
    holding.clear();
    queued.length = 0;
    void root.close();
    if (options.alignedWallClock === true) {
      vi.useRealTimers();
    }
  });

  const folder = { known: options.folderKnown ?? true };

  let stored: StoredTicks = { ...FIXED_TICKS, ...options.ticks };
  const ticksWritten: Record<string, unknown>[] = [];

  const failedOnce = new Set<string>();

  const failsOnce = (name: string) => {
    if (options.failFirst?.includes(name) !== true || failedOnce.has(name)) {
      return false;
    }

    failedOnce.add(name);

    return true;
  };

  const answer = async (command: string, args: Record<string, unknown>) => {
    const held = options.holds?.[command];

    if (held !== undefined) {
      await held.wait();
    }

    if (command !== "core_call" && options.failing?.includes(command)) {
      throw new Error(`${command} failed`);
    }

    if (command !== "core_call" && failsOnce(command)) {
      throw new Error(`${command} failed`);
    }

    switch (command) {
      case "core_call": {
        if (options.failing?.includes(String(args.op))) {
          throw new Error(`${String(args.op)} failed`);
        }

        if (failsOnce(String(args.op))) {
          throw new Error(`${String(args.op)} failed`);
        }

        const rejected = options.rejects?.[String(args.op)];

        if (rejected !== undefined) {
          throw rejected;
        }

        const replied = options.replies?.[String(args.op)];

        if (replied !== undefined) {
          return replied;
        }

        const heldOp = options.holds?.[String(args.op)];

        if (heldOp !== undefined) {
          await heldOp.wait();
        }

        const request = { ...(args.args as Record<string, unknown>) };

        delete request.repository;

        if (args.op === "scan.start") {
          request.window = "w-1";
        }

        return service.call(
          String(args.op),
          folder.known ? { ...request, repository: REPOSITORY } : request,
        );
      }
      case "window_folder":
        return folder.known ? REPOSITORY : null;
      case "adopt_scan":
        return options.origin ?? { branch: "main", commit: "abc" };
      case "read_scan_ticks":
        return stored;
      case "write_scan_ticks":
        ticksWritten.push(args);
        stored = {
          ...stored,
          describe: Boolean(args.describe),
          ticked: args.ticked as string[],
          onlyView: Boolean(args.onlyView),
          suites: args.suites as StoredTicks["suites"],
          folds: args.folds as string[],
          remembered: true,
        };

        return undefined;
      case "read_describing":
        return (
          options.describing ?? {
            batchSize: 3,
            confirmAboveUsd: 0,
          }
        );
      default:
        return undefined;
    }
  };

  rootBridge.invoke = async (command, args = {}) => {
    if (disposed) {
      staleCalls.push(command === "core_call" ? String(args.op) : command);

      return new Promise<never>(() => {});
    }

    const reply = await answer(command, args);

    options.record?.(command, args, reply, root.lines);

    return reply;
  };

  bindBridge(rootBridge);
  vi.resetModules();

  const { composeApp } = await import("../src/app-root");
  const sources = await appSources();
  const view: RecordingView = recordingView(sources.editor);
  const app = composeApp(view, sources, {
    wait: (ms) =>
      new Promise<void>((resolve) => {
        waitCalls.push({ ms, resolve, open: true });
      }),
    now: () => Date.now(),
  });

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
    staleCalls: () => [...staleCalls],
    assignFolder,
    delivery,
    waits,
    service,
    ticksWritten,
    repository: REPOSITORY,
    io: root.io,
    repositories: root.repositories,
    second: () => {
      const other = serveRoot({
        files: root.io.files,
        repositories: root.repositories,
        programs: {
          "recognizer-scan-typescript": typescriptScanner(),
          ...structureProgram(),
          ...options.programs,
        },
      });

      cleanups.push(() => {
        void other.close();
      });

      return other;
    },
    lines: root.lines,
    batches,
    testFile: `${REPOSITORY}/api/tests/a.test.ts`,
  };
}
