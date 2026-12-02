export const TOOLCHAIN_COMMANDS_VARIABLE = "RECOGNIZER_TOOLCHAIN_COMMANDS";

export interface PluginBootstrap {
  readonly pairs: Readonly<Record<string, string>>;
  readonly toolchainFolder: string | null;
}

export class PluginEnvironment {
  private constructor(readonly pairs: Readonly<Record<string, string>>) {}

  static from(bootstrap: PluginBootstrap): PluginEnvironment {
    const { toolchainFolder } = bootstrap;
    const { [TOOLCHAIN_COMMANDS_VARIABLE]: _handoff, ...pairs } =
      bootstrap.pairs;

    if (toolchainFolder === null) {
      return new PluginEnvironment(pairs);
    }

    const login = pairs.PATH ?? "";
    const searched =
      login === "" ? toolchainFolder : `${toolchainFolder}:${login}`;

    return new PluginEnvironment({ ...pairs, PATH: searched });
  }
}
