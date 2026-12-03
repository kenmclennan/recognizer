import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ScanWindow } from "./scan-window.entity.js";
import type { WindowId } from "./window-id.value-object.js";

export type ScanWindowKey = RepositoryRoot | WindowId;

export type HeldScanWindow =
  | { readonly held: true; readonly window: ScanWindow }
  | { readonly held: false };

export interface ScanWindowRepository<K extends ScanWindowKey> {
  find(key: K): HeldScanWindow;
  get(key: K): ScanWindow;
  put(key: K, window: ScanWindow): void;
  drop(key: K): void;
}
