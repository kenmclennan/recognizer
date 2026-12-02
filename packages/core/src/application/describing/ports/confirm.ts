import type { HeldLock } from "../../../domain/shared/scan-lock.port.js";

export interface Confirm {
  ask(lock: HeldLock | null): Promise<boolean>;
}
