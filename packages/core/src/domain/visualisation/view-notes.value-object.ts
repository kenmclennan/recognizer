import { InvalidRequest } from "../invalid-request.js";
import type { ViewNote } from "./view.entity.js";

export class NoteOrderError extends InvalidRequest {
  constructor(faults: string[]) {
    super(faults);
    this.name = "NoteOrderError";
  }
}

export type NotePlace = { after: string } | "first" | "last";

export class ViewNotes {
  constructor(private readonly notes: readonly ViewNote[]) {}

  lastPerPath(): ViewNote[] {
    const lastIndex = new Map<string, number>();

    this.notes.forEach((note, index) => {
      lastIndex.set(note.module, index);
    });

    return this.notes.filter(
      (note, index) => lastIndex.get(note.module) === index,
    );
  }

  ordered(): ViewNote[] {
    return this.notes.map((note) => ({
      module: note.module,
      text: note.text,
      by: note.by,
    }));
  }

  append(entry: ViewNote): ViewNote[] {
    if (this.notes.some((note) => note.module === entry.module)) {
      return this.notes.map((note) =>
        note.module === entry.module ? entry : note,
      );
    }

    return [...this.notes, entry];
  }

  place(entry: ViewNote, where: NotePlace): ViewNote[] {
    const rest = this.notes.filter((note) => note.module !== entry.module);

    if (where === "first") {
      return [entry, ...rest];
    }

    if (where === "last") {
      return [...rest, entry];
    }

    const at = rest.findIndex((note) => note.module === where.after);

    if (at === -1) {
      throw new NoteOrderError([`no note on ${where.after} to place after`]);
    }

    return [...rest.slice(0, at + 1), entry, ...rest.slice(at + 1)];
  }

  move(module: string, toIndex: number): ViewNote[] {
    const moving = this.notes.find((note) => note.module === module);

    if (moving === undefined) {
      return [...this.notes];
    }

    const rest = this.notes.filter((note) => note.module !== module);
    const index = Math.max(0, Math.min(toIndex, rest.length));

    return [...rest.slice(0, index), moving, ...rest.slice(index)];
  }

  reorder(paths: readonly string[]): ViewNote[] {
    const held = new Set(this.notes.map((note) => note.module));
    const seen = new Set<string>();
    const repeated: string[] = [];
    const unheld: string[] = [];

    for (const path of paths) {
      if (seen.has(path)) {
        if (!repeated.includes(path)) {
          repeated.push(path);
        }
      } else if (!held.has(path)) {
        unheld.push(path);
      }

      seen.add(path);
    }

    const missing = this.notes
      .map((note) => note.module)
      .filter((path) => !seen.has(path));
    const faults = [
      ...missing.map((path) => `${path} is missing from the order`),
      ...unheld.map((path) => `no note on ${path}`),
      ...repeated.map((path) => `${path} is repeated`),
    ];

    if (faults.length > 0) {
      throw new NoteOrderError(faults);
    }

    return paths.map(
      (path) => this.notes.find((note) => note.module === path) as ViewNote,
    );
  }

  numberOf(module: string): number | null {
    const at = this.notes.findIndex((note) => note.module === module);

    return at === -1 ? null : at + 1;
  }
}
