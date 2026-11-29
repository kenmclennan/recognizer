import { join } from "node:path";
import type { Io } from "../../cli.js";
import type { ScopeFiles, ScopeStaging } from "../../serve/scope-staging.js";

let counter = 0;

export class ScopeStagingAdapter implements ScopeStaging {
  constructor(private readonly io: Io) {}

  stage(
    repository: string,
    kind: string,
    modules: string[] | undefined,
    suites: unknown | undefined,
  ): ScopeFiles {
    const io = this.io;
    const directory = join(repository, ".recognizer", "cache");
    const files: string[] = [];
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
