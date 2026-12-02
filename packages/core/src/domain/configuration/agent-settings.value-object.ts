import { InvalidRequest } from "../invalid-request.js";
import type { AgentFiles } from "./agent-files.port.js";
import type { JsonText } from "./json-text.port.js";

export type AgentSettingsDocument = Record<string, unknown>;

export class AgentSettings {
  private constructor(private readonly document: AgentSettingsDocument) {}

  static read(files: AgentFiles, json: JsonText): AgentSettings {
    const text = files.readSettings();

    if (text === null) {
      return new AgentSettings({});
    }

    const path = files.settingsPath();
    let parsed: unknown;

    try {
      parsed = json.parse(text);
    } catch {
      throw new InvalidRequest([
        `${path} is not valid JSON; nothing was written`,
      ]);
    }

    if (!AgentSettings.isObject(parsed)) {
      throw new InvalidRequest([
        `${path} is not a JSON object; nothing was written`,
      ]);
    }

    if (
      parsed.permissions !== undefined &&
      !AgentSettings.isObject(parsed.permissions)
    ) {
      throw new InvalidRequest([
        `permissions in ${path} is not an object; nothing was written`,
      ]);
    }

    const deny = (parsed.permissions as AgentSettingsDocument | undefined)
      ?.deny;

    if (deny !== undefined && !Array.isArray(deny)) {
      throw new InvalidRequest([
        `permissions.deny in ${path} is not an array; nothing was written`,
      ]);
    }

    return new AgentSettings(parsed);
  }

  private static isObject(value: unknown): value is AgentSettingsDocument {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  denyList(): string[] {
    return (this.permissions()?.deny ?? []) as string[];
  }

  withDeny(deny: string[]): AgentSettings {
    const permissions: AgentSettingsDocument = { ...this.permissions() };
    const document: AgentSettingsDocument = { ...this.document, permissions };

    if (deny.length > 0) {
      permissions.deny = deny;
    } else {
      delete permissions.deny;
    }

    if (Object.keys(permissions).length === 0) {
      delete document.permissions;
    }

    return new AgentSettings(document);
  }

  serialised(): string {
    return `${JSON.stringify(this.document, null, 2)}\n`;
  }

  private permissions(): AgentSettingsDocument | undefined {
    return this.document.permissions as AgentSettingsDocument | undefined;
  }
}
