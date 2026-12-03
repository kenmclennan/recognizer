import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { type Io, nodeIo } from "../src/cli.js";
import type { AppSettingsSubject } from "./app-settings-cases.js";

export function ioOver(folder: string | undefined, home = "/nobody"): Io {
  return {
    ...nodeIo(),
    env: (name: string) =>
      name === "RECOGNIZER_APP_CONFIG_DIR"
        ? folder
        : name === "HOME"
          ? home
          : undefined,
  };
}

export function realSubject<Repository>(
  make: (io: Io) => Repository,
): AppSettingsSubject<Repository> & { folder: string } {
  const folder = join(makeTempDir("recognizer-app-settings-"), "config");
  const file = join(folder, "config.json");

  return {
    folder,
    settings: make(ioOver(folder)),
    place: (text) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, text);
    },
    text: () => (existsSync(file) ? readFileSync(file, "utf8") : null),
    leftovers: () =>
      existsSync(folder)
        ? readdirSync(folder).filter((name) => name !== "config.json")
        : [],
  };
}
