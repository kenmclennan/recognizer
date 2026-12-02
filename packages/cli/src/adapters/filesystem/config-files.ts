import { join } from "node:path";
import { RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";
import {
  type Config,
  type ConfigOptions,
  type ConfigRead,
  parseConfig,
} from "../../config-parse.js";

export function configFile(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "config.yaml");
}

export function policyFile(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "policy.yaml");
}

export function readConfig(
  io: Io,
  root: string,
  read: ConfigRead,
  options?: ConfigOptions,
): Config | null {
  const file = configFile(root);

  if (!io.exists(file)) {
    return null;
  }

  return parseConfig(io.readFile(file), read, options);
}
