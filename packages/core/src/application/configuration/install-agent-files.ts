import {
  arrangedDenyRules,
  DENY_RULES,
  denyListOf,
} from "../../domain/configuration/agent-deny-rules.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import type { AgentFiles, AgentSkill } from "./ports/agent-files.js";

type Settings = Record<string, unknown>;

function isObject(value: unknown): value is Settings {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readValidSettings(files: AgentFiles): Settings {
  const text = files.readSettings();

  if (text === null) {
    return {};
  }

  const path = files.settingsPath();
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new InvalidRequest([
      `${path} is not valid JSON; nothing was written`,
    ]);
  }

  if (!isObject(parsed)) {
    throw new InvalidRequest([
      `${path} is not a JSON object; nothing was written`,
    ]);
  }

  if (parsed.permissions !== undefined && !isObject(parsed.permissions)) {
    throw new InvalidRequest([
      `permissions in ${path} is not an object; nothing was written`,
    ]);
  }

  const deny = (parsed.permissions as Settings | undefined)?.deny;

  if (deny !== undefined && !Array.isArray(deny)) {
    throw new InvalidRequest([
      `permissions.deny in ${path} is not an array; nothing was written`,
    ]);
  }

  return parsed;
}

function serialised(settings: Settings): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

export function installAgentFiles(
  files: AgentFiles,
  skills: AgentSkill[],
): string[] {
  const settings = readValidSettings(files);
  const { deny, changes } = arrangedDenyRules(denyListOf(settings));

  if (changes.length > 0) {
    const permissions = (settings.permissions ?? {}) as Settings;

    permissions.deny = deny;
    settings.permissions = permissions;
    files.writeSettings(serialised(settings));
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

export function uninstallAgentFiles(
  files: AgentFiles,
  skills: AgentSkill[],
): string[] {
  const settings = readValidSettings(files);
  const present = denyListOf(settings);
  const changes: string[] = [];

  if (present.some((rule) => DENY_RULES.includes(rule))) {
    const kept = present.filter((rule) => !DENY_RULES.includes(rule));
    const permissions = settings.permissions as Settings;

    if (kept.length > 0) {
      permissions.deny = kept;
    } else {
      delete permissions.deny;
    }

    if (Object.keys(permissions).length === 0) {
      delete settings.permissions;
    }

    files.writeSettings(serialised(settings));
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
