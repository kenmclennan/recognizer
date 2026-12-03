import { invoke } from "@tauri-apps/api/core";
import { coreReply } from "./scan-source";
import type {
  ConfigKeysResult,
  PanesResult,
  RepositoryEdit,
  SettingEdit,
  Settings,
  SettingsModalPort,
  WriteResult,
} from "./settings-modal-port";
import { applyEdits, type StoredSettings, toValues } from "./settings-values";

export class SettingsModalSource implements SettingsModalPort {
  async readSettings(): Promise<Settings> {
    return toValues(await this.readStored());
  }

  async writeSettings(edits: SettingEdit[]): Promise<void> {
    return invoke<void>("write_settings", {
      settings: applyEdits(await this.readStored(), edits),
    });
  }

  async readPanes(): Promise<PanesResult> {
    return coreReply<PanesResult>(
      await invoke<unknown>("core_call", { op: "settings.panes", args: {} }),
    );
  }

  readConfigKeys(): Promise<ConfigKeysResult> {
    return invoke<ConfigKeysResult>("read_config_keys");
  }

  writeRepositoryConfig(
    edits: RepositoryEdit[],
    baseHash: string,
  ): Promise<WriteResult> {
    return invoke<WriteResult>("write_repository_config", { edits, baseHash });
  }

  private readStored(): Promise<StoredSettings> {
    return invoke<StoredSettings>("read_settings");
  }
}
