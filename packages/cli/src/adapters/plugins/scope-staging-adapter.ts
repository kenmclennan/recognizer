import { join } from "node:path";
import type { ScopeFiles, ScopeStaging } from "@recognizer/core";
import { RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { ensureCacheIgnore } from "../filesystem/cache-ignore.js";

let counter = 0;

const STAGED_NAME = /^serve-.+-(\d+)-\d+\.json$/;

export class ScopeStagingAdapter implements ScopeStaging {
  constructor(private readonly io: Io) {}

  private sweepStale(directory: string): void {
    let entries: { name: string; kind: string }[];

    try {
      entries = this.io.readDir(directory);
    } catch {
      return;
    }

    for (const entry of entries) {
      const owner = STAGED_NAME.exec(entry.name)?.[1];

      if (
        entry.kind !== "file" ||
        owner === undefined ||
        Number(owner) === process.pid ||
        this.io.pidAlive(Number(owner))
      ) {
        continue;
      }

      try {
        this.io.remove(join(directory, entry.name));
      } catch {}
    }
  }

  stage(
    repository: RepositoryRoot,
    kind: string,
    modules: string[] | undefined,
    suites: unknown | undefined,
  ): ScopeFiles {
    const io = this.io;
    const directory = join(repository.value, RepositoryRoot.FOLDER, "cache");
    const files: string[] = [];

    ensureCacheIgnore(io, join(directory, "staged"));

    this.sweepStale(directory);

    const write = (name: string, content: unknown): string => {
      counter += 1;

      const path = join(
        directory,
        `serve-${kind}-${name}-${process.pid}-${counter}.json`,
      );

      io.writeFile(path, JSON.stringify(content));
      files.push(path);

      return path;
    };
    const remove = () => {
      for (const path of files) {
        io.remove(path);
      }
    };

    try {
      return {
        ...(modules === undefined
          ? {}
          : { modules: write("modules", modules) }),
        ...(suites === undefined ? {} : { suites: write("suites", suites) }),
        remove,
      };
    } catch (error) {
      remove();

      throw error;
    }
  }
}
