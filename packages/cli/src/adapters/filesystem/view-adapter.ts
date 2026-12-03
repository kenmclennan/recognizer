import { join } from "node:path";
import {
  InvalidRequest,
  RepositoryRoot,
  type View,
  type ViewFile,
  ViewName,
  type ViewRead,
  type ViewRepository,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { FilesystemFailure } from "./filesystem-failure.js";
import { readViewText, serialiseView } from "./view-translator.js";

export class ViewAdapter implements ViewRepository {
  constructor(private readonly io: Io) {}

  names(root: RepositoryRoot): ViewName[] {
    try {
      return this.io
        .readDir(this.directory(root))
        .filter(
          (entry) => entry.kind === "file" && entry.name.endsWith(".json"),
        )
        .map((entry) => entry.name.slice(0, -".json".length))
        .sort((a, b) => a.localeCompare(b))
        .flatMap((text) => {
          const name = ViewName.parse(text);

          return name === null ? [] : [name];
        });
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return [];
    }
  }

  exists(root: RepositoryRoot, name: ViewName): boolean {
    return this.io.exists(this.pathOf(root, name));
  }

  read(root: RepositoryRoot, name: ViewName): ViewRead {
    return readViewText(this.io.readFile(this.pathOf(root, name)), name.value);
  }

  get(root: RepositoryRoot, name: ViewName): View {
    if (!this.exists(root, name)) {
      throw new InvalidRequest([`no such view: ${name.value}`]);
    }

    const read = this.read(root, name);

    if (!read.ok) {
      throw new InvalidRequest(read.messages);
    }

    return read.view;
  }

  file(root: RepositoryRoot, name: ViewName): ViewFile {
    return { name, text: this.io.readFile(this.pathOf(root, name)) };
  }

  write(root: RepositoryRoot, name: ViewName, view: View): void {
    const file = this.pathOf(root, name);
    const temp = `${file}.tmp`;

    this.io.writeFile(temp, serialiseView(view));
    this.io.rename(temp, file);
  }

  rename(root: RepositoryRoot, from: ViewName, to: ViewName): void {
    this.io.rename(this.pathOf(root, from), this.pathOf(root, to));
  }

  remove(root: RepositoryRoot, name: ViewName): void {
    this.io.remove(this.pathOf(root, name));
  }

  private directory(root: RepositoryRoot): string {
    return join(root.value, RepositoryRoot.FOLDER, "views");
  }

  private pathOf(root: RepositoryRoot, name: ViewName): string {
    return join(this.directory(root), `${name.value}.json`);
  }
}
