export interface AgentSkill {
  readonly folder: string;
  readonly text: string;
}

export interface AgentFiles {
  settingsPath(): string;
  skillPath(folder: string): string;
  readSettings(): string | null;
  writeSettings(text: string): void;
  readSkill(folder: string): string | null;
  writeSkill(folder: string, text: string): void;
  removeSkill(folder: string): void;
}
