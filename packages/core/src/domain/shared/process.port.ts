import type {
  Manifest,
  ManifestRead,
} from "../plugins/plugin-manifest.value-object.js";
import type { RepositoryRoot } from "./repository-root.value-object.js";

export interface PluginLimits {
  readonly graceMs: number;
  readOf(prefix: string[]): ManifestRead;
  readCommandOf(command: readonly string[]): ManifestRead;
  manifestOf(prefix: string[]): Manifest | null;
  limitMs(
    prefix: string[] | null,
    manifest?: string[] | null,
  ): number | undefined;
  nameOf(
    prefix: string[] | null,
    fallback: string,
    manifest?: string[] | null,
  ): string;
}

export type Say = (stream: "stdout" | "stderr", text: string) => void;

export interface ProcessControl {
  limits(root: RepositoryRoot): PluginLimits;
  stopAll(): Promise<void>;
}
