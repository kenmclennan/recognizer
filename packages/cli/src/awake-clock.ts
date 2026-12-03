import {
  AWAKE_GAP_MS,
  AWAKE_TICK_MS,
  type AwakeClock,
  TimerAwakeClock,
} from "@recognizer/core";

export { AWAKE_GAP_MS, AWAKE_TICK_MS, type AwakeClock, TimerAwakeClock };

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
