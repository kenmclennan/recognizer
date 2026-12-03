import type { RepositoryText } from "../repository-text.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import { KeyedFile } from "./keyed-file.entity.js";

export class ConfigFile extends KeyedFile {
  static stored(root: RepositoryRoot, stored: RepositoryText): ConfigFile {
    return new ConfigFile(root, stored.present, stored.text, stored.hash);
  }

  withText(text: string): ConfigFile {
    return new ConfigFile(this.root, true, text, null);
  }
}
