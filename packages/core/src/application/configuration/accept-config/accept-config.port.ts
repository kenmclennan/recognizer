import type { Config } from "../../../domain/configuration/config.value-object.js";
import type { ConfigRead } from "../../../domain/configuration/config-read.value-object.js";

export interface ConfigOptions {
  skipRetired?: boolean;
}

export type ConfigAcceptance =
  | { status: "accepted"; config: Config }
  | { status: "refused"; messages: string[] };

export interface AcceptConfig {
  execute(
    document: unknown,
    read: ConfigRead,
    options?: ConfigOptions,
  ): ConfigAcceptance;
}
