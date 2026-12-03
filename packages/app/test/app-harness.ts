import { afterEach, vi } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import type { AppSources, AppView, ExplorerRequest } from "../src/app-root";
import type { Selection } from "../src/canvas-state";
import { openInEditor } from "../src/editor-open";
import type { EditorPort } from "../src/editor-port";
import type { Explorer, ScanHost } from "../src/explorer";
import type { FooterView } from "../src/footer-view";
import type { HoldingView } from "../src/holding-view";
import type { MessageAction, MessageInput } from "../src/message-tray";
import type { Loaded } from "../src/scan-loading";
import type { OpenModel } from "../src/scan-open-model";
import type { OpenActions, OpenView } from "../src/scan-open-view";
import { planRequestOf, rowSensors, scanPanel } from "../src/scan-panel-model";
import type { ShowTarget } from "../src/scan-progress";
import { descriptionsOf } from "./fixtures";
import { planFactsOf, planFromFacts } from "./plan-service-fake";

type Listener = (event: { payload: unknown }) => void;

export type Bridge = {
  invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  listeners: Map<string, Set<(event: { payload: unknown }) => void>>;
  transient: WeakSet<object>;
};

export function createBridge(): Bridge {
  return {
    invoke: async () => undefined,
    listeners: new Map(),
    transient: new WeakSet(),
  };
}

const hoisted = vi.hoisted(() => ({
  invoke: async (_command: string, _args?: Record<string, unknown>) =>
    undefined as unknown,
  listeners: new Map<string, Set<(event: { payload: unknown }) => void>>(),
  transient: new WeakSet<object>(),
}));

export const bridge: Bridge = hoisted;

function coreModule(target: Bridge) {
  return {
    invoke: (command: string, args?: Record<string, unknown>) =>
      target.invoke(command, args),
  };
}

function webviewWindowModule(target: Bridge) {
  return {
    getCurrentWebviewWindow: () => ({
      label: "w-1",
      listen: async (event: string, handler: Listener) => {
        const set = target.listeners.get(event) ?? new Set();

        set.add(handler);
        target.listeners.set(event, set);

        return () => set.delete(handler);
      },
    }),
  };
}

function eventModule(target: Bridge) {
  return {
    listen: async (event: string, handler: Listener) => {
      const set = target.listeners.get(event) ?? new Set();

      set.add(handler);
      target.transient.add(handler);
      target.listeners.set(event, set);

      return () => set.delete(handler);
    },
  };
}

vi.mock("@tauri-apps/api/core", () => coreModule(hoisted));
vi.mock("@tauri-apps/api/webviewWindow", () => webviewWindowModule(hoisted));
vi.mock("@tauri-apps/api/event", () => eventModule(hoisted));

export function bindBridge(target: Bridge) {
  vi.doMock("@tauri-apps/api/core", () => coreModule(target));
  vi.doMock("@tauri-apps/api/webviewWindow", () => webviewWindowModule(target));
  vi.doMock("@tauri-apps/api/event", () => eventModule(target));
}

export function attachedCoreListeners(from: Bridge = bridge): number {
  const handlers = from.listeners.get("core-event");

  if (!handlers) {
    return 0;
  }

  return [...handlers].filter((handler) => !from.transient.has(handler)).length;
}

function withoutStructureAge(loaded: Loaded): string {
  return JSON.stringify({
    ...loaded,
    sensors: loaded.sensors.map((one) =>
      one.name === "structure" && one.status === "ran"
        ? { ...one, modifiedMs: null }
        : one,
    ),
  });
}

function onlyStructureAgeMoved(previous: Loaded, next: Loaded): boolean {
  return (
    JSON.stringify(previous) !== JSON.stringify(next) &&
    withoutStructureAge(previous) === withoutStructureAge(next)
  );
}

export type Line = Record<string, unknown>;

export type RecordedExplorer = Explorer & {
  loads: Loaded[];
  ages: Loaded[];
  reloads: number;
  host: ScanHost;
  select(selection: Selection): void;
  shown: ShowTarget[];
  carries: number;
  described: number;
};

export type Tray = {
  posted: { id: number; input: MessageInput }[];
  attached: { id: number; extra: MessageAction }[];
  withdrawn: number[];
  removed: number[];
  relabelled: { id: number; label: string }[];
};

export type RecordedOpen = {
  actions: OpenActions;
  renders: OpenModel[];
  removed: boolean;
};

export type RecordingView = AppView & {
  readonly opens: RecordedOpen[];
  readonly explorers: RecordedExplorer[];
  readonly counts: string[];
  readonly scanLines: (string | null)[];
  readonly messages: { text: string; isError: boolean }[];
  readonly posted: MessageInput[];
  readonly shown: string[];
  readonly tray: Tray;
  readonly progress: (string | null)[];
  explorer(): RecordedExplorer | null;
  loaded(): Loaded | null;
  freshnessOf(name: string): string | undefined;
  rowKindOf(name: string): Promise<string | undefined>;
  publishedRowOf(name: string): Promise<string | undefined>;
  update(): Promise<boolean>;
  rows(): Promise<ReturnType<typeof rowSensors>>;
};

export async function appSources(): Promise<AppSources> {
  const [repository, setup, editor, settings] = await Promise.all([
    import("../src/repository-source"),
    import("../src/setup-source"),
    import("../src/editor-source"),
    import("../src/settings-modal-source"),
  ]);

  return {
    repository: new repository.RepositorySource(),
    setup: new setup.SetupSource(),
    editor: new editor.EditorSource(),
    settings: new settings.SettingsModalSource(),
  };
}

export function recordingView(editor: EditorPort): RecordingView {
  const counts: string[] = [];
  const scanLines: (string | null)[] = [];
  const messages: { text: string; isError: boolean }[] = [];
  const posted: MessageInput[] = [];
  const shown: string[] = [];
  const opens: RecordedOpen[] = [];
  const explorers: RecordedExplorer[] = [];
  const progress: (string | null)[] = [];
  const tray: Tray = {
    posted: [],
    attached: [],
    withdrawn: [],
    removed: [],
    relabelled: [],
  };

  const footer: FooterView = {
    post: (input) => {
      posted.push(input);

      if (
        input.key !== undefined &&
        tray.posted.some((one) => one.input.key === input.key)
      ) {
        return null;
      }

      const id = tray.posted.length + 1;

      tray.posted.push({ id, input });

      return id;
    },
    attach: (id, extra) => {
      tray.attached.push({ id, extra });
    },
    withdraw: (id) => {
      tray.withdrawn.push(id);
    },
    remove: (id) => {
      tray.removed.push(id);
    },
    relabel: (id, label) => {
      tray.relabelled.push({ id, label });
    },
    reconcile: () => {},
    setCount: (text) => counts.push(text),
    setScan: (text) => scanLines.push(text),
    refreshAges: () => {},
  };

  const explorer = () => explorers[explorers.length - 1] ?? null;
  const loaded = () => {
    const last = explorer();

    return last === null ? null : (last.loads[last.loads.length - 1] ?? null);
  };

  const panelOf = async () => {
    const host = explorer()?.host;
    const given = loaded();

    if (host === undefined || given === null) {
      return undefined;
    }

    const inputs = await host.port.inputs();
    const input = {
      scan: host.scan(),
      config: inputs.config,
      registeredSensors: inputs.registeredSensors,
      describerRegistered: false,
      sensors: given.sensors,
      lines: { modules: given.modules },
      descriptions: descriptionsOf(given.modules, () => "missing"),
      ticks: host.ticks(),
      scans: given.repository,
      run: host.runState(),
      scanning: host.running(),
      now: Date.now(),
      installed: await host.port.sensorList(),
      ...(given.freshness === undefined ? {} : { freshness: given.freshness }),
      tests: given.tests ?? null,
    };
    const plan = await planFromFacts(planRequestOf(input), planFactsOf(input));

    return scanPanel({
      ...input,
      plan: { view: plan, settled: true },
    });
  };

  return {
    footer,
    explorers,
    counts,
    scanLines,
    messages,
    posted,
    shown,
    opens,
    tray,
    progress,
    explorer,
    loaded,
    freshnessOf: (name) => {
      const facts = loaded()?.freshness?.[name];

      if (facts === undefined) {
        return undefined;
      }

      return facts.stale ? "stale" : "current";
    },
    rowKindOf: async (name) =>
      (await panelOf())?.rows.find((row) => row.key === name)?.state.kind,
    publishedRowOf: async (name) => {
      const host = explorer()?.host;

      if (host === undefined) {
        return undefined;
      }

      return (await host.port.rows())[name];
    },
    update: async () => {
      const host = explorer()?.host;
      const panel = await panelOf();

      if (
        host === undefined ||
        panel === undefined ||
        panel.planned === null ||
        panel.button.disabled
      ) {
        return false;
      }

      host.run(panel.planned.plan.modules, panel.planned);

      return true;
    },
    rows: async () => {
      const host = explorer()?.host;

      if (host === undefined) {
        throw new Error("the panel was never handed a model");
      }

      const inputs = await host.port.inputs();

      return rowSensors(
        inputs.config,
        await host.port.sensorList(),
        inputs.registeredSensors,
      );
    },
    clear: () => {
      shown.push("clear");
    },
    showEmpty: () => {
      shown.push("empty");
    },
    showMessage: (text, isError = false) => {
      messages.push({ text, isError });
    },
    showHolding: (): HoldingView => {
      shown.push("holding");

      return {
        update: (text) => {
          progress.push(text);
        },
        remove: () => {},
      };
    },
    showOpen: (actions: OpenActions): OpenView => {
      shown.push("open");

      const recorded: RecordedOpen = { actions, renders: [], removed: false };

      opens.push(recorded);

      return {
        render: (model) => {
          recorded.renders.push(model);
        },
        remove: () => {
          recorded.removed = true;
        },
      };
    },
    showExplorer: (request: ExplorerRequest) => {
      let selection: Selection = null;

      const recorded: RecordedExplorer = {
        loads: [request.loaded],
        ages: [],
        reloads: 0,
        host: request.scanHost,
        shown: [],
        carries: 0,
        described: 0,
        toggleTree: () => {},
        carry: () => {
          recorded.carries += 1;

          return null as never;
        },
        update: (next) => {
          const last = recorded.loads[recorded.loads.length - 1];

          if (last !== undefined && onlyStructureAgeMoved(last, next)) {
            recorded.ages.push(next);
            recorded.loads[recorded.loads.length - 1] = next;

            return;
          }

          recorded.loads.push(next);
        },
        reloadSensors: async () => {
          recorded.reloads += 1;
        },
        select: (next) => {
          selection = next;
        },
        openSelectedInEditor: () => {
          void openInEditor(selection, editor, (text) =>
            posted.push({ kind: "error", text }),
          );
        },
        openLinkedView: () => {},
        refreshResponsibilities: () => {
          recorded.described += 1;
        },
        refreshPanel: () => {
          progress.push(request.scanHost.progressText());
        },
        setSetupProblems: () => {},
        show: (target) => {
          recorded.shown.push(target);
        },
        dispose: () => {},
      };

      explorers.push(recorded);
      shown.push("explorer");
      request.onKeys([]);

      return recorded;
    },
    openSettings: () => ({ close: () => {} }) as never,
    openSetup: () => ({ close: () => {} }) as never,
  };
}

export const cleanups: (() => void)[] = [];

export function disposeRoots() {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }

  hoisted.listeners.clear();
}

afterEach(disposeRoots);

export type TimedResult<T> = { value: T; elapsedMs: number; limitMs: number };

export async function timeEndToEnd<T>(
  serve: { signal(ms: number): Promise<void> },
  options: {
    limitMs: number;
    action: () => void | Promise<void>;
    until: () => T | undefined;
  },
): Promise<TimedResult<T>> {
  const limitMs = scaledTimeout(options.limitMs);
  const start = performance.now();

  await options.action();

  for (;;) {
    const value = options.until();
    const elapsedMs = performance.now() - start;

    if (value !== undefined) {
      if (elapsedMs > limitMs) {
        throw new Error(
          `held after ${Math.round(elapsedMs)} ms, over the ${limitMs} ms limit`,
        );
      }

      return { value, elapsedMs, limitMs };
    }

    if (elapsedMs > limitMs) {
      throw new Error(
        `did not hold within ${limitMs} ms (elapsed ${Math.round(elapsedMs)} ms)`,
      );
    }

    await serve.signal(50);
  }
}

const SETTLE_CEILING_MS = 240_000;

export async function untilScanSettled(
  root: {
    service: {
      signal(ms: number): Promise<void>;
      call(op: string, args: Record<string, unknown>): Promise<Line>;
    };
    repository: string;
    view: { explorer(): { host: { running(): boolean } } | null | undefined };
    adoptions(): number;
  },
  adoptedSince: number,
): Promise<void> {
  let settled = false;
  let asking = false;

  await untilHolds(
    root.service,
    () => {
      if (!asking) {
        asking = true;

        void root.service
          .call("scan.status", { repository: root.repository })
          .then((answer) => {
            const status = answer.ok as { running?: boolean } | null;

            settled = status?.running !== true;
          })
          .finally(() => {
            asking = false;
          });
      }

      const idle = root.view.explorer()?.host.running() === false;

      return settled && idle && root.adoptions() > adoptedSince
        ? true
        : undefined;
    },
    SETTLE_CEILING_MS,
    "the crap scan to end and be adopted",
  );
}

export async function untilHolds<T>(
  serve: { signal(ms: number): Promise<void> },
  until: () => T | undefined,
  limitMs = 60_000,
  label = "the condition",
): Promise<T> {
  try {
    return (await timeEndToEnd(serve, { limitMs, action: () => {}, until }))
      .value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    throw new Error(`waiting for ${label}: ${message}`, { cause: error });
  }
}
