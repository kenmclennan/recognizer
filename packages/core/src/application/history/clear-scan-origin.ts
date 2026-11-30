import type { WindowBaselines } from "../../domain/history/window-baselines.js";

export function clearScanOrigin(
  baselines: WindowBaselines,
  key: string,
  closed = false,
): null {
  if (closed) {
    baselines.drop(key);
  } else {
    const state = baselines.peek(key);

    if (state !== undefined) {
      state.origin = null;
    }
  }

  return null;
}
