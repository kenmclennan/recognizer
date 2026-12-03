import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { FileStamp, RepositoryRoot, WorkTree } from "@recognizer/core";
import { FilesystemFailure } from "./filesystem-failure.js";

export class WorkTreeAdapter implements WorkTree {
  async isFile(root: RepositoryRoot, relative: string): Promise<boolean> {
    try {
      return (await stat(join(root.value, relative))).isFile();
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return false;
    }
  }

  async stamp(
    root: RepositoryRoot,
    relative: string,
  ): Promise<FileStamp | null> {
    try {
      const meta = await stat(join(root.value, relative));

      return meta.isFile()
        ? { modified: meta.mtimeMs, length: meta.size }
        : null;
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }
  }

  async hash(root: RepositoryRoot, relative: string): Promise<string | null> {
    try {
      return createHash("sha256")
        .update(await readFile(join(root.value, relative)))
        .digest("hex");
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }
  }

  async exists(root: RepositoryRoot, relative: string): Promise<boolean> {
    try {
      await stat(join(root.value, relative));

      return true;
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return false;
    }
  }

  async walk(
    root: RepositoryRoot,
    relative: string,
    descend: (path: string) => Promise<boolean>,
  ): Promise<readonly string[]> {
    let entries: import("node:fs").Dirent[];

    try {
      entries = await readdir(join(root.value, relative), {
        withFileTypes: true,
      });
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return [];
    }

    const found: string[] = [];

    for (const entry of entries) {
      const path = relative === "" ? entry.name : `${relative}/${entry.name}`;

      if (entry.isDirectory()) {
        if (await descend(path)) {
          found.push(...(await this.walk(root, path, descend)));
        }
      } else if (entry.isFile()) {
        found.push(path);
      }
    }

    return found;
  }
}
