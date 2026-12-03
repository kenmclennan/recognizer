import {
  BoundedText,
  type Diagnosis,
  type EarlierFailure,
  PluginLifecycle,
  type PluginOutcome,
  type RunChange,
  RunChanges,
  type RunningWork,
  type RunView,
  ScanRun,
  TickSelection,
} from "@recognizer/core";
import { IdlePhases, type ScanRunRecord, type ScanTicks } from "recognizer";
import type { ScanOrigin } from "./footer-scan";
import { loadedUnchanged, sameStructure } from "./loaded-unchanged";
import type { MessageAction, MessageInput } from "./message-tray";
import { activityOf } from "./repository-state-model";
import type { PlannedRun } from "./scan-freshness";
import type { Loaded } from "./scan-loading";
import {
  DESCRIBE_KEY,
  effectiveTicks,
  type RowSensor,
  type RunState,
} from "./scan-panel-model";
import type { RunEvent, ScanPort, ScanRunResult } from "./scan-port";
import {
  NO_OVERLAY,
  type ProgressOverlay,
  progressOfRun,
  type RunProgress,
  type RunRow,
  type ShowTarget,
  scanningLine,
} from "./scan-progress";
import type { ScanReport } from "./scan-report";
import { isActive as isRunActive, type RunInput } from "./scan-run-model";
import { CoreUnavailable, unavailableResult } from "./scan-source";

export type Registered = {
  sensors: Pick<RowSensor, "name" | "display" | "runsTests" | "suites">[];
  describerRegistered: boolean;
  installedKnown?: boolean;
};

export type ProgressUpdate = {
  scanning: string | null;
};

export type RunSnapshotPort = {
  run: () => RunView | null;
  outcomes: () => Record<string, PluginOutcome>;
  earlierFailure: () => EarlierFailure | null;
  work: () => RunningWork;
  onRun: (handler: (run: RunView | null) => void) => () => void;
};

export type RescanPorts<Carried> = {
  port: ScanPort;
  snapshot: RunSnapshotPort;
  windowLabel: () => string;
  registered: () => Promise<Registered>;
  load: (report: ScanReport) => Loaded;
  sense: (loaded: Loaded) => Promise<Loaded>;
  resense: () => Promise<Loaded | null>;
  adopt: () => Promise<ScanOrigin>;
  carry: () => Carried | null;
  replace: (loaded: Loaded, carried: Carried | null) => void;
  update: (loaded: Loaded) => boolean;
  adopted: (origin: ScanOrigin) => void;
  describedLine: () => void;
  progress: (update: ProgressUpdate) => void;
  settled: () => void;
  attached: () => void;
  hasExplorer: () => boolean;
  blocked: (text: string, posted?: boolean) => void;
  withdraw: (id: number) => void;
  post: (input: MessageInput) => number | null;
  attach: (id: number, extra: MessageAction) => void;
  openLog: (path: string) => void;
  show: (target: ShowTarget) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

export type Rescanner = {
  run: (
    modules?: readonly string[] | null,
    planned?: PlannedRun,
  ) => Promise<void>;
  stop: () => Promise<void>;
  answerDescribe: (describe: boolean) => Promise<void>;
  refresh: () => Promise<void>;
  loadTicks: () => Promise<void>;
  ticks: () => ScanTicks;
  setTicks: (next: ScanTicks) => void;
  runState: () => RunState;
  running: () => boolean;
  external: () => boolean;
  progress: () => RunProgress;
  runView: () => RunInput;
};

const DEFAULT_TICKS: ScanTicks = {
  describe: false,
  ticked: [],
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
};

export function caughtUp(view: RunView | null, scan: ScanRunRecord): boolean {
  if (view === null || view.id !== scan.run_id || isRunActive(view)) {
    return false;
  }

  const sensor = scan.failure?.sensor;

  if (sensor === undefined || sensor === "scan") {
    return true;
  }

  const plugin = view.plugins.find(
    (candidate) => candidate.phase === "sense" && candidate.name === sensor,
  );

  return plugin === undefined || PluginLifecycle.of(plugin).ended();
}

function failureText(result: ScanRunResult): string | null {
  switch (result.status) {
    case "command-missing":
      return result.hint;
    case "failed":
      return result.stderr.trim() === ""
        ? `recognizer scan exited ${result.exitCode}`
        : result.stderr.trim();
    case "refused":
      return result.reason;
    default:
      return null;
  }
}

export function durationText(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function refusedText(gaps: ScanRunRecord["gaps"]): string {
  const first = gaps[0];
  const count = `${gaps.length} ${gaps.length === 1 ? "problem" : "problems"}`;

  return first === undefined ? count : `${count}: ${first.line}`;
}

function startedText(names: string): string {
  return names === "" ? "Scan started" : `Scan started - ${names}`;
}

function isActive(record: ScanRunRecord | null): boolean {
  return (
    record !== null &&
    (record.phase === "checking" || record.phase === "running")
  );
}

export function createRescanner<Carried>(
  ports: RescanPorts<Carried>,
): Rescanner {
  let own: Promise<void> | null = null;
  let queued = false;
  let activeSeen: string | null = null;
  let attachedToOther = false;
  let seenRun: RunView | null = null;
  let applied: Loaded | null = null;
  let ticks: ScanTicks = DEFAULT_TICKS;
  let remembered = false;
  let ticksLoaded = false;
  let progressRunId: string | null = null;
  let overlay: ProgressOverlay = NO_OVERLAY;
  let appliedRunId: string | null = null;
  let processed: RunView | null = null;
  let queueSeen: RunView | null = null;
  let linkedFailures = new Set<number>();

  let rows: RunRow[] = [];
  let heading: string | null = null;
  let headingNames = false;
  let failureIds: number[] = [];
  let extractIds = new Map<string, { id: number; reason: string }>();
  let sensorIds = new Map<string, { id: number; reason: string }>();
  let splitting: Promise<void> = Promise.resolve();
  let lastUpdate: ProgressUpdate = { scanning: null };
  let record: ScanRunRecord | null = null;
  let begunRunId: string | null = null;
  let liveRunId: string | null = null;
  const endedRunIds = new Set<string>();
  let unseenFailureRunId: string | null = null;
  let ownEnd: ScanRunRecord | null = null;
  let lateEnd: { since: number; after: string | null } | null = null;
  let starting: { at: number } | null = null;
  let scanStartedWall: number | null = null;
  let ownWindow: { from: number; to: number | null } | null = null;
  let startedFrom: string | null = null;
  let ownRunId: string | null = null;
  let adoptedAtOpen: string | null = null;
  let seenFirst = false;
  let adoptedThisScan = false;
  let adoptionRunId: string | null = null;
  let adoptedAtWall: number | null = null;
  let keepStructure = false;
  const wallNow = ports.now;
  const openedWall = wallNow();
  let externalQueue: Promise<void> = Promise.resolve();
  let runViewWaiters: (() => void)[] = [];

  function progressNow(): RunProgress {
    const beganRun =
      progressRunId !== null &&
      seenRun !== null &&
      seenRun.id === progressRunId;
    const stoppedBeforeBegin =
      progressRunId === null &&
      seenRun !== null &&
      seenRun.state === "stopped" &&
      seenRun.id === activeSeen;
    const shown = beganRun || stoppedBeforeBegin ? seenRun : null;

    const progress = progressOfRun(shown, overlay);

    if (
      shown !== null &&
      progress.done &&
      !progress.stopped &&
      !overlay.done &&
      appliedRunId !== shown.id
    ) {
      return { ...progress, done: false };
    }

    return progress;
  }

  function isOver(run: RunView): boolean {
    return run.state !== "checking" && run.state !== "running";
  }

  function resetProgress() {
    progressRunId = null;
    appliedRunId = null;
    overlay = NO_OVERLAY;
  }

  function emit(update: { scanning: string | null }) {
    lastUpdate = { ...update };
    ports.progress(lastUpdate);
  }

  function publish() {
    const line = scanningLine(
      rows,
      ports.snapshot.work().started,
      progressNow(),
    );

    emit({
      scanning:
        line === null || heading === null || (headingNames && line.plugin)
          ? (line?.text ?? null)
          : `${heading} ${line.text}`,
    });
  }

  function names(display: string[], describe: boolean): string {
    return [...display, ...(describe ? ["describe"] : [])].join(", ");
  }

  async function writeTicks(registered: Registered) {
    const plain = registered.sensors
      .filter(({ runsTests }) => !runsTests)
      .map(({ name }) => name);

    await ports.port.writeTicks({
      describe: ticks.describe,
      ticked:
        registered.installedKnown === false
          ? [...new Set([...(ticks.ticked ?? plain), ...ticks.armed])]
          : [
              ...(ticks.ticked ?? plain).filter((name) => plain.includes(name)),
              ...ticks.armed.filter(
                (name) =>
                  !plain.includes(name) &&
                  registered.sensors.some(
                    (one) => one.name === name && one.runsTests,
                  ),
              ),
            ],
      onlyView: ticks.onlyView,
      suites: ticks.suites,
      folds: ticks.folds,
    });
    remembered = true;
  }

  function apply(loaded: Loaded) {
    const previous = applied;

    if (loadedUnchanged(previous, loaded) && ports.hasExplorer()) {
      return;
    }

    applied = loaded;

    if (sameStructure(previous, loaded) && ports.update(loaded)) {
      return;
    }

    ports.replace(loaded, ports.carry());
  }

  let adopting: Promise<void> | null = null;

  function claimAdoption(scanned: ReturnType<typeof ports.load>) {
    if (adoptedThisScan) {
      return Promise.resolve();
    }

    if (adopting === null) {
      adopting = (async () => {
        const loaded = await ports.sense(scanned);
        const origin = await ports.adopt();

        adoptedThisScan = true;
        ports.adopted(origin);
        apply(loaded);
      })().finally(() => {
        adopting = null;
      });
    }

    return adopting;
  }

  let settleBlockedRunId: string | null = null;
  let settling: Promise<boolean> | null = null;

  function settle(): Promise<boolean> {
    if (settling === null) {
      settling = settleOnce().finally(() => {
        settling = null;
      });
    }

    return settling;
  }

  async function readCached(): Promise<
    { scanned: Loaded } | { unreadable: string }
  > {
    try {
      return { scanned: ports.load(await ports.port.readCache()) };
    } catch (error) {
      return { unreadable: String(error) };
    }
  }

  function blockSettle(reason: string) {
    if (settleBlockedRunId === null || settleBlockedRunId !== begunRunId) {
      settleBlockedRunId = begunRunId;
      ports.blocked(reason);
    }
  }

  async function settleOnce(): Promise<boolean> {
    try {
      return await settleOnCache();
    } catch (error) {
      blockSettle(String(error));

      return false;
    } finally {
      ports.settled();
    }
  }

  async function settleOnCache(): Promise<boolean> {
    if (adoptedThisScan) {
      return true;
    }

    const cached = await readCached();

    if ("unreadable" in cached) {
      blockSettle(cached.unreadable);

      return false;
    }

    const { scanned } = cached;

    if (
      keepStructure &&
      ports.hasExplorer() &&
      (scanned.scans.length === 0 || sameStructure(applied, scanned))
    ) {
      return false;
    }

    await claimAdoption(scanned);

    return true;
  }

  async function openFromCache(): Promise<boolean> {
    if (ports.hasExplorer() || adoptedThisScan) {
      return false;
    }

    const cached = await readCached();

    if ("unreadable" in cached) {
      ports.post({
        kind: "error",
        text: `The last scan could not be read: ${cached.unreadable}`,
      });

      return false;
    }

    if (cached.scanned.scans.length === 0) {
      return false;
    }

    try {
      await claimAdoption(cached.scanned);

      return true;
    } catch (error) {
      ports.post({
        kind: "error",
        text: `The last scan could not be opened: ${String(error)}`,
      });

      return false;
    }
  }

  async function openRefused(text: string) {
    if (ports.hasExplorer()) {
      return;
    }

    if (!(await openFromCache())) {
      ports.blocked(text);
    }
  }

  async function reload() {
    const loaded = await ports.resense();

    if (loaded === null || loadedUnchanged(applied, loaded)) {
      return;
    }

    apply(loaded);
  }

  async function reloadOrPost() {
    try {
      await reload();
    } catch (error) {
      ports.post({ kind: "error", text: `Sensors failed: ${String(error)}` });
    }
  }

  function postFailure(name: string, reason: string) {
    const target: ShowTarget = { kind: "sensor", name, reason };

    const id = ports.post({
      kind: "error",
      text: `${name} failed: ${reason}`,
      action: { label: "Show", run: () => ports.show(target) },
    });

    if (id !== null) {
      sensorIds.set(name, { id, reason });
    }

    remember(id);
  }

  function remember(id: number | null) {
    if (id !== null) {
      failureIds.push(id);
    }
  }

  function postDescribed() {
    const described = progressNow().describe;

    if (described === null) {
      return;
    }

    const first = described.firstFailure;

    const id = ports.post({
      kind: "info",
      text: `Describe wrote ${described.done - described.failed} lines, ${described.failed} files failed.`,
      ...(first === null
        ? {}
        : {
            action: {
              label: "Show" as const,
              run: () =>
                ports.show({
                  kind: "module",
                  id: first.item,
                  reason: first.reason,
                }),
            },
          }),
    });

    if (first !== null) {
      remember(id);
    }
  }

  type Effect = () => Promise<void> | void;

  function applyChange(change: RunChange): Effect | null {
    switch (change.kind) {
      case "describe-started":
        return null;
      case "described":
        return () => ports.describedLine();
      case "describe-ended":
        return null;
      case "sense-started":
        return null;
      case "sense-ended":
        if (change.outcome === "failed") {
          postFailure(change.name, change.reason);
        }

        return () => reload();
      case "extract-ended":
        if (change.outcome === "failed") {
          const id = ports.post({
            kind: "error",
            text: `${change.name} failed: ${change.reason}`,
          });

          remember(id);

          if (id !== null) {
            extractIds.set(change.name, { id, reason: change.reason });
          }
        }

        return null;
    }
  }

  async function drain(deferSettle = false): Promise<boolean> {
    const after = queueSeen;

    const draining = liveRunId ?? begunRunId;

    if (after === null || draining === null || after.id !== draining) {
      if (after !== null && isOver(after)) {
        appliedRunId = after.id;
      }

      return false;
    }

    const base =
      processed !== null && processed.id === after.id ? processed : null;
    const wasSettled =
      overlay.extractSettled ||
      (base !== null && progressOfRun(base).extractSettled);

    processed = after;

    const effects: Effect[] = [];

    for (const change of RunChanges.between(base, after).list()) {
      const effect = applyChange(change);

      if (effect !== null) {
        effects.push(effect);
      }
    }

    publish();

    const owesSettle =
      deferSettle &&
      !wasSettled &&
      progressOfRun(after, overlay).extractSettled;

    if (
      !deferSettle &&
      !wasSettled &&
      progressOfRun(after, overlay).extractSettled
    ) {
      await settle();
      publish();
    }

    try {
      for (const effect of effects) {
        await effect();
      }
    } finally {
      if (isOver(after)) {
        appliedRunId = after.id;
        publish();
      }
    }

    return owesSettle;
  }

  function linkLog() {
    const path = progressNow().logPath;

    if (path === null) {
      return;
    }

    const open: MessageAction = {
      label: "Open log",
      run: () => ports.openLog(path),
    };

    for (const id of failureIds) {
      if (!linkedFailures.has(id)) {
        linkedFailures.add(id);
        ports.attach(id, open);
      }
    }
  }

  async function beginRun(scan: ScanRunRecord, keepAdopted = false) {
    const adoptedAtAttach =
      adoptionRunId === null &&
      adoptedThisScan &&
      (attachedToOther ||
        (adoptedAtWall !== null &&
          Date.parse(scan.started_at) <= adoptedAtWall));

    if (
      own === null &&
      !keepAdopted &&
      !adoptedAtAttach &&
      adoptionRunId !== scan.run_id
    ) {
      adoptedThisScan = false;
    }

    adoptionRunId = scan.run_id;

    const registered = await ports.registered();
    const display = (name: string) =>
      registered.sensors.find((one) => one.name === name)?.display ?? name;

    begunRunId = scan.run_id;
    liveRunId = scan.run_id;
    failureIds = [];
    extractIds = new Map();
    sensorIds = new Map();
    linkedFailures = new Set();
    rows = [
      ...(scan.describe
        ? [{ key: DESCRIBE_KEY, display: "Descriptions" }]
        : []),
      ...scan.sensors.map((name) => ({ key: name, display: display(name) })),
    ];
    resetProgress();
    progressRunId = scan.run_id;
    ports.post({
      kind: "info",
      text: startedText(names(scan.sensors.map(display), scan.describe)),
    });
    publish();
    await drain();
  }

  function mergedExtract(
    scan: ScanRunRecord,
  ): { name: string; id: number } | null {
    if (scan.phase !== "failed" || scan.failure === null) {
      return null;
    }

    const { sensor, reason } = scan.failure;
    if (sensor !== "scan") {
      return null;
    }

    for (const [name, held] of extractIds) {
      if (BoundedText.of(held.reason).reason() === reason) {
        return { name, id: held.id };
      }
    }

    return null;
  }

  function mergedSensor(
    scan: ScanRunRecord,
  ): { name: string; id: number; reason: string } | null {
    if (scan.phase !== "failed" || scan.failure === null) {
      return null;
    }

    const { sensor } = scan.failure;
    const held = sensorIds.get(sensor);

    if (sensor === "scan" || extractIds.has(sensor) || held === undefined) {
      return null;
    }

    return { name: sensor, id: held.id, reason: held.reason };
  }

  function failedText(
    failure: EarlierFailure["failure"],
    exit: number | null,
  ): MessageInput {
    return {
      kind: "error",
      text: `Scan failed - ${
        failure === null
          ? `recognizer scan exited ${exit ?? 1}`
          : `${failure.sensor}: ${failure.reason}`
      }`,
    };
  }

  function postEarlierFailure() {
    const notice = ports.snapshot.earlierFailure();

    if (
      notice === null ||
      own === null ||
      scanStartedWall === null ||
      endedRunIds.has(notice.runId)
    ) {
      return;
    }

    endedRunIds.add(notice.runId);
    ports.post(failedText(notice.failure, notice.exit));
  }

  function endText(scan: ScanRunRecord): MessageInput {
    if (scan.phase === "finished") {
      const began = Date.parse(scan.started_at);
      const ended = Date.parse(scan.ended_at ?? scan.started_at);

      return {
        kind: "done",
        text: `Scan complete - ${durationText(
          Number.isNaN(began) || Number.isNaN(ended) ? 0 : ended - began,
        )}`,
      };
    }

    return failedText(scan.failure, scan.exit);
  }

  async function endRun(scan: ScanRunRecord, late = false) {
    if (endedRunIds.has(scan.run_id)) {
      return;
    }

    endedRunIds.add(scan.run_id);

    if (
      begunRunId !== scan.run_id &&
      (scan.phase === "finished" || scan.phase === "failed")
    ) {
      await beginRun(scan, late);
    }

    liveRunId = null;
    starting = null;

    if (scan.phase === "refused") {
      const text = refusedText(scan.gaps);

      ports.post({ kind: "warning", text: `Scan refused - ${text}` });
      overlay = { ...overlay, done: true };
      publish();
      await openRefused(text);
      ports.settled();

      return;
    }

    if (scan.phase !== "finished" && scan.phase !== "failed") {
      overlay = { ...overlay, stopped: true };
      publish();

      await reloadOrPost();

      ports.settled();

      return;
    }

    const idle =
      scan.exit === 0 || scan.exit === 1 ? IdlePhases.of(scan) : null;

    if (idle !== null && idle.phases().length > 0) {
      const text = idle.nothingRanText();

      resetProgress();
      emit({ scanning: null });
      ports.post({ kind: "error", text: `Scan failed - ${text}` });
      ports.blocked(text, true);
      ports.settled();

      return;
    }

    let owesSettle = false;

    if (own === null) {
      queueSeen = seenRun;
      owesSettle = await drain(true);
    }

    const message = endText(scan);
    const mergedSensorMessage = mergedSensor(scan);
    const merged = mergedExtract(scan);

    if (merged !== null) {
      ports.withdraw(merged.id);
      failureIds = failureIds.filter((id) => id !== merged.id);
      extractIds.delete(merged.name);
    }

    if (mergedSensorMessage !== null) {
      ports.withdraw(mergedSensorMessage.id);
      failureIds = failureIds.filter((id) => id !== mergedSensorMessage.id);
      sensorIds.delete(mergedSensorMessage.name);
    }

    const target: ShowTarget | null =
      mergedSensorMessage === null
        ? null
        : {
            kind: "sensor",
            name: mergedSensorMessage.name,
            reason: mergedSensorMessage.reason,
          };
    const id = ports.post(
      target === null
        ? message
        : {
            ...message,
            action: { label: "Show", run: () => ports.show(target) },
          },
    );

    if (scan.phase === "failed") {
      remember(id);
    }

    keepStructure = scan.phase === "failed" && scan.failure?.sensor === "scan";

    if (!progressNow().extractSettled) {
      overlay = { ...overlay, extractSettled: true };
      await settle();
    } else if (owesSettle) {
      await settle();
    }

    if (adoptedThisScan || ports.hasExplorer()) {
      await reloadOrPost();
    }

    overlay = { ...overlay, done: true };
    postDescribed();
    publish();
    linkLog();

    ports.settled();
  }

  function takeOwnEnd(): ScanRunRecord | null {
    const ended = ownEnd;

    ownEnd = null;

    return ended;
  }

  async function vanished() {
    liveRunId = null;
    begunRunId = null;
    resetProgress();
    emit({ scanning: null });

    await settle();
  }

  function progressOfRecord(): RunProgress {
    if (record !== null && record.run_id === unseenFailureRunId) {
      return progressOfRun(null);
    }

    const owned =
      record === null ||
      isActive(record) ||
      starting !== null ||
      record.run_id === begunRunId ||
      record.run_id === ownRunId;

    return owned ? progressNow() : progressOfRun(null);
  }

  function isForeignEnd(next: ScanRunRecord): boolean {
    if (
      (next.phase !== "refused" &&
        next.phase !== "finished" &&
        next.phase !== "failed") ||
      next.run_id === liveRunId ||
      next.run_id === begunRunId
    ) {
      return false;
    }

    const at = Date.parse(next.started_at);

    if (at < openedWall) {
      return false;
    }

    return !(
      ownWindow !== null &&
      at >= ownWindow.from &&
      (ownWindow.to === null || at <= ownWindow.to)
    );
  }

  async function takeRecord(next: ScanRunRecord | null) {
    if (next === null) {
      record = null;
      seenFirst = false;
      adoptedAtOpen = null;

      if (liveRunId !== null && own === null) {
        await vanished();
      }

      return;
    }

    if (!seenFirst) {
      seenFirst = true;

      if (!isActive(next)) {
        adoptedAtOpen = next.run_id;
      }
    }

    if (
      own !== null &&
      scanStartedWall !== null &&
      !isActive(next) &&
      Date.parse(next.started_at) < scanStartedWall
    ) {
      return;
    }

    if (starting !== null && next.run_id !== startedFrom) {
      starting = null;
    }

    if (own !== null && next.run_id !== startedFrom) {
      ownRunId = next.run_id;
    }

    record = next;

    const mine = own !== null && next.run_id === ownRunId;

    if (
      lateEnd !== null &&
      !isActive(next) &&
      next.run_id !== lateEnd.after &&
      Date.parse(next.started_at) >= lateEnd.since
    ) {
      lateEnd = null;

      if (next.phase === "finished" || next.phase === "failed") {
        void waitForRunView(next).then(() => {
          externalQueue = externalQueue
            .then(async () => {
              await endRun(next, true);
              ports.progress(lastUpdate);
            })
            .catch(() => {});
        });

        return;
      }

      await endRun(next, true);

      return;
    }

    if (isActive(next)) {
      if (begunRunId !== next.run_id) {
        await beginRun(next);
      }

      return;
    }

    if (isForeignEnd(next)) {
      if (next.phase === "refused") {
        await endRun(next);

        return;
      }

      if (next.phase === "failed") {
        unseenFailureRunId = next.run_id;
      }

      void waitForRunView(next).then(() => {
        externalQueue = externalQueue
          .then(async () => {
            await endRun(next, true);
            ports.progress(lastUpdate);
          })
          .catch(() => {});
      });

      return;
    }

    if (mine) {
      ownEnd = next;
    } else if (liveRunId === next.run_id) {
      await endRun(next);
    }
  }

  function onRun(event: RunEvent) {
    externalQueue = externalQueue
      .then(async () => {
        await takeRecord(event.run);

        ports.progress(lastUpdate);
      })
      .catch(() => {});
  }

  ports.port.onRun(onRun);

  seenRun = ports.snapshot.run();
  queueSeen = seenRun;
  processed = seenRun;

  ports.snapshot.onRun((next) => {
    seenRun = next;

    externalQueue = externalQueue.then(postEarlierFailure).catch(() => {});

    if (
      next !== null &&
      (next.state === "checking" || next.state === "running")
    ) {
      activeSeen = next.id;
    }

    if (
      next !== null &&
      next.state === "stopped" &&
      activeSeen === null &&
      own !== null &&
      next.id !== startedFrom
    ) {
      activeSeen = next.id;
    }

    if (
      next !== null &&
      next.state === "finished" &&
      activeSeen === null &&
      own !== null &&
      scanStartedWall !== null &&
      next.startedBy === "app" &&
      next.id !== startedFrom &&
      Date.parse(next.startedAt) >= scanStartedWall
    ) {
      activeSeen = next.id;
    }

    if (next !== null && next.id === activeSeen && !isRunActive(next)) {
      publish();
      ports.progress(lastUpdate);
    }

    externalQueue = externalQueue
      .then(async () => {
        queueSeen = next;
        await drain();
        linkLog();
        ports.progress(lastUpdate);
      })
      .catch(() => {});

    for (const waiter of [...runViewWaiters]) {
      waiter();
    }
  });

  async function execute(
    modules: readonly string[] | null,
    planned?: PlannedRun,
  ) {
    try {
      await splitting;
      await executeScan(modules, planned);
    } finally {
      if (ownWindow !== null) {
        ownWindow = { ...ownWindow, to: wallNow() };
      }

      scanStartedWall = null;
      heading = null;
      headingNames = false;
    }
  }

  async function endRefused(result: ScanRunResult): Promise<boolean> {
    if (result.status === "gaps") {
      resetProgress();
      emit({ scanning: null });
      const refusal = refusedText(result.gaps);

      ports.post({ kind: "warning", text: `Scan refused - ${refusal}` });
      await openRefused(refusal);
      ports.settled();

      return true;
    }

    const text = failureText(result);

    if (text === null) {
      return false;
    }

    resetProgress();
    emit({ scanning: null });
    ports.post({
      kind: result.status === "refused" ? "warning" : "error",
      text: `Scan ${result.status === "refused" ? "refused" : "failed"} - ${text}`,
    });
    await openFromCache();
    ports.blocked(text, true);
    ports.settled();

    return true;
  }

  async function planIntent(
    modules: readonly string[] | null,
    effective: ReturnType<typeof effectiveTicks>,
  ) {
    try {
      return (
        await ports.port.plan({
          repository: ".",
          mode: "rescan",
          ticks: effective,
          scope: modules,
          changed: [],
          added: [],
        })
      ).intent;
    } catch (error) {
      if (error instanceof CoreUnavailable) {
        const result = unavailableResult(error.unavailable);

        if (await endRefused(result)) {
          return null;
        }
      }

      throw error;
    }
  }

  async function waitForRunView(record: ScanRunRecord) {
    if (caughtUp(seenRun, record)) {
      return;
    }

    await new Promise<void>((resolve) => {
      const finish = () => {
        runViewWaiters = runViewWaiters.filter((entry) => entry !== check);
        resolve();
      };

      const check = () => {
        if (caughtUp(seenRun, record)) {
          finish();
        }
      };

      runViewWaiters.push(check);
      ports.wait(ScanRun.IDLE_POLL_MS).then(finish, finish);
    });
  }

  async function awaitRunView(record: ScanRunRecord) {
    if (record.phase !== "finished" && record.phase !== "failed") {
      return;
    }

    await waitForRunView(record);
    await externalQueue;
  }

  async function executeScan(
    modules: readonly string[] | null,
    planned?: PlannedRun,
  ) {
    attachedToOther = false;

    const registered = await ports.registered();

    if (!ticksLoaded) {
      await loadTicks();
    }

    const effective = effectiveTicks(ticks, registered.describerRegistered);
    const intent = planned?.plan ?? (await planIntent(modules, effective));

    if (intent === null) {
      return;
    }

    const plan = TickSelection.of(effective).onlyArmed(
      { ...intent, ...(planned === undefined ? { describeAll: false } : {}) },
      registered.sensors
        .filter(({ runsTests }) => runsTests)
        .map(({ name }) => name),
    );

    heading = planned?.progress ?? null;
    headingNames = planned?.names === true;

    if (!remembered) {
      await writeTicks(registered);
    }

    failureIds = [];
    extractIds = new Map();
    sensorIds = new Map();
    adoptedThisScan = false;
    adoptionRunId = null;
    rows = [
      ...(plan.describe
        ? [{ key: DESCRIBE_KEY, display: "Descriptions" }]
        : []),
      ...plan.sense.map((name) => ({
        key: name,
        display:
          registered.sensors.find((one) => one.name === name)?.display ?? name,
      })),
    ];

    resetProgress();
    startedFrom = record?.run_id ?? null;
    ownRunId = null;
    keepStructure = false;
    ownEnd = null;
    lateEnd = null;
    scanStartedWall = wallNow();
    ownWindow = { from: scanStartedWall, to: null };
    adoptedAtWall = scanStartedWall;
    starting = { at: scanStartedWall };
    publish();

    let result: ScanRunResult;

    try {
      result = await ports.port.run(
        planned?.plannedMs === undefined
          ? plan
          : { ...plan, plannedMs: planned.plannedMs },
      );
    } catch (error) {
      result = { status: "failed", exitCode: -1, stderr: String(error) };
    }

    await externalQueue;

    if (result.status === "attached") {
      attachedToOther = true;
      ownRunId = null;
      starting = null;

      const finished = takeOwnEnd();

      if (finished !== null) {
        await awaitRunView(finished);
        await endRun(finished);

        return;
      }

      await openFromCache();

      if (ports.hasExplorer()) {
        ports.settled();
      } else {
        ports.attached();
      }

      return;
    }

    const ended = takeOwnEnd();

    if (ended !== null) {
      await awaitRunView(ended);
      await endRun(ended);

      return;
    }

    lateEnd =
      result.status === "finished" && scanStartedWall !== null
        ? { since: scanStartedWall, after: startedFrom }
        : null;
    liveRunId = null;

    if (
      (result.status === "gaps" &&
        result.gaps.every((gap) => gap.id.startsWith("toolchain:"))) ||
      result.status === "stopped" ||
      result.status === "command-missing" ||
      result.status === "refused" ||
      result.status === "failed"
    ) {
      starting = null;
    }

    if (await endRefused(result)) {
      return;
    }

    if (result.status === "stopped") {
      overlay = { ...overlay, stopped: true };
      publish();

      await reloadOrPost();

      ports.settled();

      return;
    }

    const adoptNow = ports.hasExplorer() && !adoptedThisScan;

    keepStructure = result.status === "finished" && result.exitCode !== 0;

    if (adoptNow) {
      await settle();
    }

    if (adoptedThisScan || ports.hasExplorer()) {
      await reloadOrPost();
    }

    overlay = { ...overlay, done: true };
    publish();

    if (!ports.hasExplorer()) {
      await settle();
      publish();

      return;
    }

    if (!adoptNow) {
      ports.settled();
    }
  }

  async function loadTicks() {
    const stored = await ports.port.readTicks();
    const storedTicked = stored.ticked ?? null;

    const loaded: ScanTicks = {
      describe: stored.describe,
      ticked: storedTicked ?? (stored.sensors ? null : []),
      armed: ticks.armed,
      onlyView: stored.onlyView === true,
      suites: stored.suites ?? {},
      folds: stored.folds ?? [],
    };

    ticks = loaded;
    remembered = stored.remembered;
    ticksLoaded = true;

    if (storedTicked === null) {
      return;
    }

    splitting = ports
      .registered()
      .then((registered) => {
        const isArmed = (name: string) =>
          registered.sensors.some((one) => one.name === name && one.runsTests);

        ticks = {
          ...loaded,
          ticked: storedTicked.filter((name) => !isArmed(name)),
          armed: storedTicked.filter(isArmed),
        };
      })
      .catch(() => {});
  }

  const rescanner: Rescanner = {
    run(modules = null, planned) {
      if (own !== null && (queued || rescanner.running())) {
        return own;
      }

      const previous = own;

      queued = previous !== null;

      const begin = () => {
        queued = false;
        activeSeen = null;

        return execute(modules, planned);
      };

      const started: Promise<void> = (
        previous === null ? begin() : previous.then(begin, begin)
      )
        .catch((error: unknown) => {
          ports.blocked(String(error));
          ports.settled();
        })
        .finally(() => {
          if (own === started) {
            own = null;
          }

          ports.progress(lastUpdate);
        });

      own = started;

      return started;
    },
    async stop() {
      if (own === null && !activityOf(ports.snapshot.run(), false).busy) {
        return;
      }

      await ports.port.stop();

      if (own !== null) {
        await own;
      }
    },
    async answerDescribe(describe) {
      if (progressNow().describeAsk === null) {
        return;
      }

      try {
        await ports.port.answerDescribe(describe);
      } catch (error) {
        ports.post({ kind: "error", text: String(error) });
      }
    },
    async refresh() {
      await reloadOrPost();
    },
    loadTicks,
    ticks: () => ticks,
    setTicks(next) {
      ticks = next;

      void ports.registered().then((registered) => writeTicks(registered));
    },
    runState: () => {
      const failures: Record<string, string> = {};
      const diagnoses: Record<string, Diagnosis> = {};
      const ranAt: Record<string, number> = {};

      for (const [key, outcome] of Object.entries(ports.snapshot.outcomes())) {
        ranAt[key] = outcome.finishedAt;

        if (outcome.failure !== null) {
          failures[key] = outcome.failure.reason;

          if (outcome.failure.diagnosis !== null) {
            diagnoses[key] = outcome.failure.diagnosis;
          }
        }
      }

      return { ...ports.snapshot.work(), failures, diagnoses, ranAt };
    },
    running: () => {
      const held = ports.snapshot.run();

      if (held !== null && held.id === activeSeen && !isRunActive(held)) {
        return false;
      }

      return own !== null || activityOf(held, false).busy;
    },
    external: () => {
      const held = ports.snapshot.run();
      const from = held?.startedFrom ?? null;
      const ownRun =
        own !== null &&
        held?.startedBy === "app" &&
        (from === null ? !attachedToOther : from === ports.windowLabel());

      return activityOf(held, ownRun).external;
    },
    progress: progressNow,
    runView: () => ({
      run: ports.snapshot.run(),
      progress: progressOfRecord(),
      starting,
      adoptedAtOpen,
    }),
  };

  return rescanner;
}
