export type MissedReason = "excluded" | "unowned" | "unknown";

export interface MissedModules {
  sensor: string;
  reason: MissedReason;
  modules: string[];
  languages?: string[];
}
