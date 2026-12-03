export type MissedReason = "excluded" | "unowned" | "unknown";

export interface MissedModules {
  readonly sensor: string;
  readonly reason: MissedReason;
  readonly modules: readonly string[];
  readonly languages?: readonly string[];
}
