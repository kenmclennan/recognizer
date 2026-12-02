import type { RepositoryRoot } from "./repository-root.value-object.js";

export interface PluginLimits {
  readonly pluginLimits: true;
}

export type Say = (stream: "stdout" | "stderr", text: string) => void;

export interface ProcessControl {
  limits(root: RepositoryRoot): PluginLimits;
  stopAll(): Promise<void>;
}
