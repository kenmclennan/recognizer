import type { WindowId } from "../../../domain/history/window-id.value-object.js";

export interface EndGitWatch {
  execute(window: WindowId): void;
}
