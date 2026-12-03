import { composeApp, RealAppTimers } from "../src/app-root";
import { domViewOver } from "../src/dom-view";
import { EditorSource } from "../src/editor-source";
import type { Carried, Explorer } from "../src/explorer";
import { buildFooter } from "../src/footer-view";
import { RepositorySource } from "../src/repository-source";
import { ResponsibilitiesSource } from "../src/responsibilities-source";
import { SettingsModalSource } from "../src/settings-modal-source";
import { SetupSource } from "../src/setup-source";
import { WindowSource } from "../src/window-source";
import { answerFor, type Recording } from "./look-recording";
import { changed } from "./look-until";

type Internals = {
  invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  transformCallback: (callback: (event: unknown) => void) => number;
  unregisterCallback: () => void;
  metadata: unknown;
};

type Bridge = {
  callbacks: Map<number, (event: unknown) => void>;
  listening: Map<string, number[]>;
  next: number;
};

export type Sent = { command: string; args: Record<string, unknown> };

export type Hold = (
  command: string,
  args: Record<string, unknown>,
  call: number,
) => Promise<unknown> | undefined;

export type Answer = (
  command: string,
  args: Record<string, unknown>,
) => unknown;

export type Served = {
  drained: () => Promise<void>;
  quiet: () => boolean;
  release: (mark: string) => void;
  stop: () => void;
  sent: () => Sent[];
  pending: () => number;
};

export type Drawn = {
  explorer: () => Explorer | null;
  release: (mark: string) => void;
  dispose: () => void;
  sent: () => Sent[];
  drained: () => Promise<void>;
  quiet: () => boolean;
  pending: () => number;
};

export type DrawOptions = {
  until?: string;
  carried?: Carried | null;
  hold?: Hold;
  answer?: Answer;
  claimed?: string[];
};

export function installRecording(
  given: Recording,
  options: {
    until?: string;
    hold?: Hold;
    answer?: Answer;
    claimed?: string[];
  } = {},
): Served {
  const recording = { ...given, events: [...given.events] };
  const marks = given.marks ?? {};
  const batchEnds = new Set(given.batches ?? []);
  let served = 0;
  let joining = false;
  const commandMarks = given.commandMarks ?? {};
  let commandLimit =
    options.until === undefined ? undefined : commandMarks[options.until];
  let limit =
    options.until === undefined
      ? recording.events.length
      : (marks[options.until] ?? 0);
  const target = window as unknown as { __TAURI_INTERNALS__: Internals };
  const host = window as unknown as { __lookBridge?: Bridge };

  host.__lookBridge ??= { callbacks: new Map(), listening: new Map(), next: 1 };

  const shared = host.__lookBridge;
  const { callbacks, listening } = shared;
  const claimed = new Set<string>(options.claimed ?? []);
  const claimable = new Set(
    recording.commands.flatMap(({ args, reply }) => {
      if (args.op !== "scan.start") {
        return [];
      }

      const ok = (reply as { ok?: unknown } | null)?.ok;

      return typeof ok === "string" ? [ok] : [];
    }),
  );
  const firstStartAt = Math.min(
    ...recording.commands.flatMap(({ args, at }) =>
      args.op === "scan.start" && at !== undefined ? [at] : [],
    ),
  );
  const startedRecords = recording.events.flatMap((event, index) =>
    recording.holdRunRecords === true &&
    (event as { run?: unknown }).run !== undefined &&
    (event as { run?: unknown }).run !== null &&
    index >= firstStartAt
      ? [index]
      : [],
  );
  let pending = 0;
  let parked = 0;
  let deferred = 0;
  let starts = 0;
  const runEvents: string[] = [];
  const runAt: number[] = [];
  let stopped = false;
  let dripping = false;
  let started = false;
  const sent: Sent[] = [];
  const calls = new Map<string, number>();

  (window as unknown as { __lookDbg: () => string }).__lookDbg = () =>
    JSON.stringify({
      served,
      limit,
      stopped,
      dripping,
      started,
      settling: pending - parked,
      parked,
      deferred,
      runEvents,
      runAt,
      starts,
      claimed: [...claimed],
      total: recording.events.length,
      next: JSON.stringify(recording.events[served] ?? null).slice(0, 200),
    });

  const awaitingStart = () => {
    const claimedBy = startedRecords.indexOf(served) + 1;

    return claimedBy > 0 && starts < claimedBy;
  };

  const drip = () => {
    dripping = false;

    if (stopped || served >= limit) {
      return;
    }

    const listeners = listening.get("core-event") ?? [];

    if (listeners.length === 0) {
      dripping = true;
      setTimeout(drip, 0);

      return;
    }

    const recorded = recording.events[served];
    const payload = recorded;
    const stream = (payload as { stream?: string }).stream;

    if (stream !== undefined && claimable.has(stream) && !claimed.has(stream)) {
      dripping = true;
      setTimeout(drip, 0);

      return;
    }

    if (awaitingStart()) {
      dripping = true;
      setTimeout(drip, 0);

      return;
    }

    if (pending - parked > 0) {
      deferred += 1;
      changed();
      dripping = true;
      setTimeout(drip, 0);

      return;
    }

    served += 1;
    changed();

    const run = (payload as { run?: { phase?: string } } | null)?.run;

    if (run !== undefined && run !== null) {
      runEvents.push(`${served - 1}:${run.phase}`);
      runAt.push(starts);
    }

    for (const id of listeners) {
      callbacks.get(id)?.({ event: "core-event", id, payload });
    }

    const failed =
      (payload as { outcome?: { status?: string } }).outcome?.status ===
      "failed";

    if (failed) {
      joining = true;
    }

    if (joining && served < limit && !batchEnds.has(served)) {
      drip();

      return;
    }

    joining = false;

    dripping = true;

    setTimeout(drip, 0);
  };

  (
    window as unknown as { __TAURI_EVENT_PLUGIN_INTERNALS__: unknown }
  ).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };

  target.__TAURI_INTERNALS__ = {
    invoke: async (command, args) => {
      pending += 1;
      changed();

      try {
        return await answerInvoke(command, args);
      } finally {
        pending -= 1;
        changed();
      }
    },
    transformCallback: (callback) => {
      const id = shared.next;

      shared.next += 1;
      callbacks.set(id, callback);

      return id;
    },
    unregisterCallback: () => {},
    metadata: {
      currentWindow: { label: "w-1" },
      currentWebview: { label: "w-1", windowLabel: "w-1" },
    },
  };

  async function answerInvoke(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<unknown> {
    if (command === "plugin:event|listen") {
      const event = String(args?.event);

      listening.set(event, [
        ...(listening.get(event) ?? []),
        Number(args?.handler),
      ]);

      return 0;
    }

    if (command.startsWith("plugin:event|")) {
      return 0;
    }

    if (!command.startsWith("plugin:")) {
      sent.push({ command, args: args ?? {} });
      changed();
    }

    const key = `${command} ${JSON.stringify(args ?? {})}`;
    const call = (calls.get(key) ?? 0) + 1;

    calls.set(key, call);

    const held = options.hold?.(command, args ?? {}, call);
    const declared = options.answer?.(command, args ?? {});
    const reply =
      declared !== undefined
        ? declared
        : answerFor(
            recording,
            command,
            args,
            options.until === undefined ? undefined : limit,
            call,
            commandLimit,
          );

    if (!started && command === "core_call") {
      started = true;
      dripping = true;
      setTimeout(drip, 0);
    }

    if (held !== undefined) {
      parked += 1;
      changed();

      try {
        await held;
      } finally {
        parked -= 1;
        changed();
      }
    }

    const claim = (reply as { ok?: unknown } | null)?.ok;

    if (
      command === "core_call" &&
      (args as { op?: string } | undefined)?.op === "scan.start"
    ) {
      starts += 1;
      changed();
    }

    if (command === "core_call" && typeof claim === "string") {
      claimed.add(claim);
      changed();
    }

    return reply;
  }

  return {
    drained: async () => {
      while (!stopped && served < limit && !awaitingStart()) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    },
    release: (mark) => {
      limit = marks[mark] ?? limit;
      changed();
      commandLimit = commandMarks[mark] ?? commandLimit;

      if (!stopped && started && !dripping) {
        dripping = true;
        setTimeout(drip, 0);
      }
    },
    stop: () => {
      stopped = true;
      changed();
    },
    sent: () => [...sent],
    pending: () => pending,
    quiet: () =>
      pending - parked === 0 && (stopped || served >= limit || awaitingStart()),
  };
}

let live: Drawn | null = null;

export async function drawRecording(
  container: HTMLElement,
  recording: Recording,
  options: DrawOptions = {},
): Promise<Drawn> {
  live?.dispose();
  live = null;

  const served = installRecording(recording, {
    ...(options.until === undefined ? {} : { until: options.until }),
    ...(options.hold === undefined ? {} : { hold: options.hold }),
    ...(options.answer === undefined ? {} : { answer: options.answer }),
    ...(options.claimed === undefined ? {} : { claimed: options.claimed }),
  });

  const footerElement =
    document.getElementById("footer") ?? document.createElement("footer");
  const editor = new EditorSource();
  const inner = domViewOver(container, buildFooter(footerElement), {
    editor,
    responsibilities: new ResponsibilitiesSource(),
    window: new WindowSource(),
  });
  const built: Explorer[] = [];
  let carried = options.carried ?? null;
  const app = composeApp(
    {
      ...inner,
      showExplorer: (request) => {
        const explorer = inner.showExplorer(
          carried === null ? request : { ...request, carried },
        );

        carried = null;
        built.push(explorer);

        return explorer;
      },
    },
    {
      repository: new RepositorySource(),
      setup: new SetupSource(),
      editor,
      settings: new SettingsModalSource(),
    },
    new RealAppTimers(),
  );

  void app.started;

  for (let waited = 0; waited < 20000; waited += 50) {
    if (container.querySelector(".rail-scan") !== null) {
      await served.drained();

      const drawn: Drawn = {
        explorer: () => built[built.length - 1] ?? null,
        release: (mark) => served.release(mark),
        dispose: () => {
          served.stop();

          for (const explorer of built.splice(0)) {
            explorer.dispose();
          }
        },
        sent: () => served.sent(),
        drained: () => served.drained(),
        quiet: () => served.quiet(),
        pending: () => served.pending(),
      };

      live = drawn;

      return drawn;
    }

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  throw new Error(
    `the recording never drew an explorer: ${container.innerHTML.slice(0, 300)}`,
  );
}

export async function settle(
  drawn: Drawn | null = live,
  turns = 20000,
): Promise<void> {
  if (drawn === null) {
    throw new Error("there is no drawn recording to settle");
  }

  let calm = 0;
  let seen = drawn.sent().length;

  for (let turn = 0; turn < turns; turn += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const count = drawn.sent().length;

    if (drawn.quiet() && count === seen) {
      calm += 1;

      if (calm >= 3) {
        return;
      }
    } else {
      calm = 0;
    }

    seen = count;
  }

  throw new Error("the page never settled");
}
