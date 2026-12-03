import {
  type HeldScanWindow,
  ScanWindow,
  type ScanWindowKey,
  type ScanWindowRepository,
} from "@recognizer/core";

export class MemoryScanWindowsAdapter<K extends ScanWindowKey>
  implements ScanWindowRepository<K>
{
  private readonly windows = new Map<string, ScanWindow>();

  find(key: K): HeldScanWindow {
    const window = this.windows.get(key.value);

    return window === undefined ? { held: false } : { held: true, window };
  }

  get(key: K): ScanWindow {
    return this.windows.get(key.value) ?? ScanWindow.empty();
  }

  put(key: K, window: ScanWindow): void {
    this.windows.set(key.value, window);
  }

  drop(key: K): void {
    this.windows.delete(key.value);
  }
}
