import {
  backstopStep,
  decideStop,
  leadsOwnGroup,
  type StopFacts,
  type StopOwner,
} from "@recognizer/core";
import { ActiveRunAdapter } from "../adapters/filesystem/active-run-adapter.js";
import type { Io } from "../cli.js";
import type { ScanRunRecord } from "../scan-marker.js";
import type { StopBackstops } from "./stop-backstops.js";

export const SIGNAL_BACKSTOP_MS = 15_000;
export const BACKSTOP_CHECK_MS = 250;

export interface Signals {
  signal(pid: number, group: boolean, name: "SIGTERM" | "SIGKILL"): void;
  later(ms: number, action: () => void): void;
}

export function systemSignals(): Signals {
  return {
    signal: (pid, group, name) => {
      try {
        process.kill(group ? -pid : pid, name);
      } catch {}
    },
    later: (ms, action) => {
      setTimeout(action, ms);
    },
  };
}

function factsOf(io: Io, run: ScanRunRecord): StopFacts {
  return {
    selfPid: io.pid(),
    runGroup: io.processGroup(run.pid),
    selfGroup: io.processGroup(io.pid()),
  };
}

export function stopMarkerProcess(
  io: Io,
  repository: string,
  owner: StopOwner,
  signals: Signals,
  backstopMs: number = SIGNAL_BACKSTOP_MS,
  backstops?: StopBackstops,
): void {
  const run: ScanRunRecord | null = new ActiveRunAdapter(io).current(
    repository,
  );

  if (run === null) {
    return;
  }

  const action = decideStop(run, factsOf(io, run), owner);

  if (action === "none") {
    return;
  }

  if (action === "signal-group") {
    signals.signal(run.pid, true, "SIGTERM");
    holdBackstop(io, repository, run, signals, backstopMs, backstops);

    return;
  }

  signals.signal(run.pid, false, "SIGTERM");
}

function holdBackstop(
  io: Io,
  repository: string,
  run: ScanRunRecord,
  signals: Signals,
  backstopMs: number,
  backstops: StopBackstops | undefined,
): void {
  const release = backstops?.begin() ?? (() => {});
  let waited = 0;

  const check = () => {
    const now = new ActiveRunAdapter(io).current(repository);
    const step = backstopStep(
      run,
      now,
      waited,
      backstopMs,
      leadsOwnGroup(run, factsOf(io, run)),
    );

    if (step !== "wait") {
      if (step === "kill") {
        signals.signal(run.pid, true, "SIGKILL");
      }

      release();

      return;
    }

    const next = Math.min(BACKSTOP_CHECK_MS, backstopMs - waited);

    waited += next;
    signals.later(next, check);
  };

  const first = Math.min(BACKSTOP_CHECK_MS, backstopMs);

  waited += first;
  signals.later(first, check);
}
