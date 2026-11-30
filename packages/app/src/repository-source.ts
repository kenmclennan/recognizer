import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ScanOrigin } from "./footer-scan";

export const repositorySource = {
  windowFolder: () => invoke<string | null>("window_folder"),
  adoptScan: () => invoke<ScanOrigin>("adopt_scan"),
  chooseFolder: () => invoke<void>("choose_folder"),
  onFolderAssigned: (run: () => void) => listen("folder-assigned", () => run()),
  onRescan: (run: () => void) => listen("rescan", () => run()),
  onOpenSettings: (run: () => void) => listen("open-settings", () => run()),
};

export type RepositorySource = typeof repositorySource;
