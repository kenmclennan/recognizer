import type { AgentDenyRules } from "./agent-deny-rules.specification.js";
import type { ProtectedPaths } from "./protected-paths.value-object.js";

export interface AgentSkill {
  readonly folder: string;
  readonly text: string;
}

export interface AgentFiles {
  settingsPath(): string;
  skillPath(folder: string): string;
  denyRules(paths: ProtectedPaths): AgentDenyRules;
  readSettings(): string | null;
  writeSettings(text: string): void;
  readSkill(folder: string): string | null;
  writeSkill(folder: string, text: string): void;
  removeSkill(folder: string): void;
}
