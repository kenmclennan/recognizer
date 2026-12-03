import type {
  AgentFiles,
  AgentSkill,
} from "../../../domain/configuration/agent-files.port.js";
import { AgentSettings } from "../../../domain/configuration/agent-settings.value-object.js";
import type { JsonText } from "../../../domain/configuration/json-text.port.js";
import { ProtectedPaths } from "../../../domain/configuration/protected-paths.value-object.js";
import type { InstallAgentFiles } from "./install-agent-files.port.js";

export class InstallAgentFilesUseCase implements InstallAgentFiles {
  constructor(
    private readonly files: AgentFiles,
    private readonly json: JsonText,
  ) {}

  execute(skills: AgentSkill[]): string[] {
    const files = this.files;

    const settings = AgentSettings.read(files, this.json);
    const { deny, changes } = files
      .denyRules(ProtectedPaths.recognizer())
      .arranged(settings.denyList());

    if (changes.length > 0) {
      files.writeSettings(settings.withDeny(deny).serialised());
    }

    const skillLines: string[] = [];

    for (const skill of skills) {
      const existing = files.readSkill(skill.folder);

      if (existing === null || existing !== skill.text) {
        files.writeSkill(skill.folder, skill.text);
        skillLines.push(
          `${existing === null ? "wrote" : "updated"} ${files.skillPath(skill.folder)}`,
        );
      }
    }

    return [...skillLines, ...changes];
  }
}
