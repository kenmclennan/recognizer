import { join } from "node:path";
import { appConfigDir } from "../../app-settings.js";
import type { Io } from "../../cli.js";
import { saveRepositoryText } from "./save-repository-text.js";

export function loadAppStateFile(io: Io, name: string): unknown {
  const file = join(appConfigDir(io), name);

  if (!io.exists(file)) {
    return null;
  }

  try {
    return JSON.parse(io.readFile(file));
  } catch {
    return null;
  }
}

export function storeAppStateFile(io: Io, name: string, value: unknown): void {
  saveRepositoryText(
    io,
    join(appConfigDir(io), name),
    `${JSON.stringify(value, null, 2)}\n`,
  );
}
