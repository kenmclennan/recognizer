import { join } from "node:path";
import type { Io } from "./cli.js";

const CONFIG_DIR_ENV = "RECOGNIZER_APP_CONFIG_DIR";

export function appConfigDir(io: Io): string {
  const override = io.env(CONFIG_DIR_ENV);

  if (override !== undefined && override !== "") {
    return override;
  }

  return join(
    io.env("HOME") ?? "",
    "Library",
    "Application Support",
    "com.kenmclennan.recognizer",
  );
}
