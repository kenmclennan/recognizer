import { ScanWindow } from "../../../domain/history/scan-window.entity.js";

export class ScanWindowsService {
  private readonly windows = new Map<string, ScanWindow>();

  find(key: string): ScanWindow | undefined {
    return this.windows.get(key);
  }

  get(key: string): ScanWindow {
    return this.windows.get(key) ?? ScanWindow.empty();
  }

  put(key: string, window: ScanWindow): void {
    this.windows.set(key, window);
  }

  drop(key: string): void {
    this.windows.delete(key);
  }
}
