import { join, sep } from "node:path";
import { RECOGNIZER_FOLDER } from "@recognizer/core";
import type { Io } from "../../cli.js";

const MARKER = `${sep}${RECOGNIZER_FOLDER}${sep}cache`;

export function cacheFolderOf(path: string): string | null {
  const index = path.indexOf(`${MARKER}${sep}`);

  if (index === -1) {
    return null;
  }

  return path.slice(0, index + MARKER.length);
}

export function ensureCacheIgnore(io: Io, path: string): void {
  const folder = cacheFolderOf(path);

  if (folder === null) {
    return;
  }

  io.createExclusive(join(folder, ".gitignore"), "*\n");
}
