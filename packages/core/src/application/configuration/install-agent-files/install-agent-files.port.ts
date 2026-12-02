import type { AgentSkill } from "../../../domain/configuration/agent-files.port.js";

export interface InstallAgentFiles {
  execute(skills: AgentSkill[]): string[];
}
