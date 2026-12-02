import type { AgentSkill } from "../../../domain/configuration/agent-files.port.js";

export interface UninstallAgentFiles {
  execute(skills: AgentSkill[]): string[];
}
