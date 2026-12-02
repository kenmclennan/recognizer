export interface AwakeClock {
  now(): number;
  after(ms: number, fn: () => void): () => void;
  start(): void;
  stop(): void;
}

export interface AwakeClockOptions<Timer> {
  readonly read: () => number;
  readonly setTimer: (fn: () => void, ms: number) => Timer;
  readonly clearTimer: (timer: Timer) => void;
  readonly setBeatTimer?: (fn: () => void, ms: number) => Timer;
  readonly tickMs?: number;
  readonly gapMs?: number;
}

export const AWAKE_TICK_MS = 1000;

export const AWAKE_GAP_MS = 10_000;

export class TimerAwakeClock<Timer> implements AwakeClock {
  private readonly tickMs: number;
  private readonly gapMs: number;
  private readonly setBeatTimer: (fn: () => void, ms: number) => Timer;
  private readonly held: {
    last: number;
    slept: number;
    heartbeat: Timer | undefined;
    running: boolean;
  };

  constructor(private readonly options: AwakeClockOptions<Timer>) {
    this.tickMs = options.tickMs ?? AWAKE_TICK_MS;
    this.gapMs = options.gapMs ?? AWAKE_GAP_MS;
    this.setBeatTimer = options.setBeatTimer ?? options.setTimer;
    this.held = {
      last: options.read(),
      slept: 0,
      heartbeat: undefined,
      running: false,
    };
  }

  private sync(): void {
    const current = this.options.read();
    const elapsed = current - this.held.last;

    if (elapsed > this.gapMs) {
      this.held.slept += elapsed - this.tickMs;
    }

    this.held.last = current;
  }

  private beat(): void {
    this.sync();

    if (this.held.running) {
      this.held.heartbeat = this.setBeatTimer(() => this.beat(), this.tickMs);
    }
  }

  now(): number {
    this.sync();

    return this.held.last - this.held.slept;
  }

  after(ms: number, fn: () => void): () => void {
    const began = this.now();

    let timer: Timer | undefined;
    let cleared = false;

    const arm = (remaining: number): void => {
      timer = this.options.setTimer(() => {
        timer = undefined;

        if (cleared) {
          return;
        }

        const left = ms - (this.now() - began);

        if (left > 0) {
          arm(left);

          return;
        }

        fn();
      }, remaining);
    };

    arm(ms);

    return () => {
      cleared = true;

      if (timer !== undefined) {
        this.options.clearTimer(timer);
        timer = undefined;
      }
    };
  }

  start(): void {
    if (this.held.running) {
      return;
    }

    this.held.running = true;
    this.sync();
    this.held.heartbeat = this.setBeatTimer(() => this.beat(), this.tickMs);
  }

  stop(): void {
    this.held.running = false;

    if (this.held.heartbeat !== undefined) {
      this.options.clearTimer(this.held.heartbeat);
      this.held.heartbeat = undefined;
    }
  }
}

export function systemAwakeClock(): AwakeClock {
  const clock = new TimerAwakeClock<NodeJS.Timeout>({
    read: () => Number(process.hrtime.bigint() / 1_000_000n),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    setBeatTimer: (fn, ms) => {
      const timer = setTimeout(fn, ms);

      timer.unref();

      return timer;
    },
    clearTimer: (timer) => clearTimeout(timer),
  });

  clock.start();

  return clock;
}
