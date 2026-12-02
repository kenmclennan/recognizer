import type { HeldLock } from "../shared/scan-lock.port.js";

export interface Confirm {
  ask(lock: HeldLock | null): Promise<boolean>;
}
