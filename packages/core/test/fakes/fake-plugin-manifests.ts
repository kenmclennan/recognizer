import {
  type DocumentValidators,
  type ManifestRead,
  ManifestReply,
  type PluginCommands,
  type PluginManifests,
} from "../../src/index.js";

export class FakePluginManifests implements PluginManifests {
  constructor(
    private readonly commands: PluginCommands,
    private readonly validators: DocumentValidators,
  ) {}

  readProgram(prefix: readonly string[]): ManifestRead {
    return new ManifestReply(
      prefix.join(" "),
      this.commands.manifest([...prefix, "manifest"]),
    ).read(this.validators);
  }

  readCommand(words: readonly string[]): ManifestRead {
    return new ManifestReply(
      words.join(" "),
      this.commands.manifest(words),
    ).read(this.validators);
  }
}
