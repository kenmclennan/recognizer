import { DENY_RULES } from "../../../domain/configuration/agent-deny-rules.specification.js";
import type {
  AgentFiles,
  AgentSkill,
} from "../../../domain/configuration/agent-files.port.js";
import { AgentSettings } from "../../../domain/configuration/agent-settings.value-object.js";
import type { JsonText } from "../../../domain/configuration/json-text.port.js";
import type { UninstallAgentFiles } from "./uninstall-agent-files.port.js";

export class UninstallAgentFilesUseCase implements UninstallAgentFiles {
  constructor(
    private readonly files: AgentFiles,
    private readonly json: JsonText,
  ) {}

  execute(skills: AgentSkill[]): string[] {
    const files = this.files;

    const settings = AgentSettings.read(files, this.json);
    const present = settings.denyList();
    const changes: string[] = [];

    if (present.some((rule) => DENY_RULES.includes(rule))) {
      const kept = present.filter((rule) => !DENY_RULES.includes(rule));

      files.writeSettings(settings.withDeny(kept).serialised());
      changes.push(
        ...present
          .filter((rule) => DENY_RULES.includes(rule))
          .map((rule) => `removed deny rule ${rule}`),
      );
    }

    const skillLines: string[] = [];

    for (const skill of skills) {
      if (files.readSkill(skill.folder) === null) {
        continue;
      }

      files.removeSkill(skill.folder);
      skillLines.push(`removed ${files.skillPath(skill.folder)}`);
    }

    return [...skillLines, ...changes];
  }
}
