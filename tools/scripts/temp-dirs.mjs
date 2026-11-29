import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const created = [];

let exitHandlerRegistered = false;

export function makeTempDir(prefix, base = tmpdir()) {
  if (!exitHandlerRegistered) {
    exitHandlerRegistered = true;
    process.once("exit", removeTempDirs);
  }

  const directory = mkdtempSync(join(base, prefix));

  created.push(directory);

  return directory;
}

const SOCKET_FOLDER_BYTES = 100 - "/a.sock".length - 1;

export function makeSocketDir(prefix) {
  const probe = join(tmpdir(), `${prefix}XXXXXX`);
  const base =
    Buffer.byteLength(probe) <= SOCKET_FOLDER_BYTES ? tmpdir() : "/tmp";
  const directory = makeTempDir(prefix, base);

  if (Buffer.byteLength(join(directory, "s.sock")) > 100) {
    throw new Error(
      `the socket folder ${directory} leaves no room for a socket name`,
    );
  }

  return directory;
}

export function removeTempDirs() {
  for (const directory of created.splice(0)) {
    rmSync(directory, { recursive: true, force: true, maxRetries: 10 });
  }
}
