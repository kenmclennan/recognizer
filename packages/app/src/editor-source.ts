import { invoke } from "@tauri-apps/api/core";
import type { EditorPort } from "./editor-port";

export class EditorSource implements EditorPort {
  openFile(relative: string, line?: number): Promise<void> {
    return invoke<void>("open_in_editor", { relative, line });
  }

  openFolder(): Promise<void> {
    return invoke<void>("open_folder_in_editor");
  }
}
