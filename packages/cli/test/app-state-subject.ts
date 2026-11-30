import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import type { Io } from "../src/cli.js";
import { ioOver } from "./app-settings-subject.js";

export interface AppStateSubject<Repository> {
  repository: Repository;
  place(text: string): void;
  text(): string | null;
  leftovers(): string[];
}

export function realAppStateSubject<Repository>(
  fileName: string,
  make: (io: Io) => Repository,
): AppStateSubject<Repository> & { folder: string } {
  const folder = join(makeTempDir("recognizer-app-state-"), "config");
  const file = join(folder, fileName);

  return {
    folder,
    repository: make(ioOver(folder)),
    place: (text) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, text);
    },
    text: () => (existsSync(file) ? readFileSync(file, "utf8") : null),
    leftovers: () =>
      existsSync(folder)
        ? readdirSync(folder).filter((name) => name !== fileName)
        : [],
  };
}
