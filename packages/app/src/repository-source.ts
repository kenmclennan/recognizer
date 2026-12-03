import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ScanOrigin } from "./footer-scan";

export class RepositorySource {
  windowFolder(): Promise<string | null> {
    return invoke<string | null>("window_folder");
  }

  adoptScan(): Promise<ScanOrigin> {
    return invoke<ScanOrigin>("adopt_scan");
  }

  chooseFolder(): Promise<void> {
    return invoke<void>("choose_folder");
  }

  onFolderAssigned(run: () => void): Promise<UnlistenFn> {
    return listen("folder-assigned", () => run());
  }

  onRescan(run: () => void): Promise<UnlistenFn> {
    return listen("rescan", () => run());
  }

  onOpenSettings(run: () => void): Promise<UnlistenFn> {
    return listen("open-settings", () => run());
  }
}
