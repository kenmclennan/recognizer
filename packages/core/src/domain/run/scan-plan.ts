import type { MissedModules } from "../missed-modules.js";
import type { ScanIntent } from "../scan-plan.js";
import type { ScanTicks } from "../scan-ticks.js";

export type PlanMode = "bring" | "rescan";

export type PlanRequest = {
  repository: string;
  mode: PlanMode;
  ticks: ScanTicks;
  scope: string[] | null;
  changed: string[];
  added: string[];
};

export type ScanPlanView = {
  intent: ScanIntent;
  dropped: string[];
  modules: number;
  idle: boolean;
  work: Record<string, number>;
  gaps: Record<string, string[]>;
  never: string[];
  missed: MissedModules[];
};
