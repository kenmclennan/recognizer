import {
  type View,
  ViewName,
  type ViewRead,
  type ViewRepository,
} from "../../src/index.js";

export class FakeViewRepository implements ViewRepository {
  readonly views = new Map<string, View>();
  readonly invalid = new Map<string, string[]>();
  readonly texts = new Map<string, string>();
  readonly written: string[] = [];
  readonly renamed: { from: string; to: string }[] = [];
  readonly removed: string[] = [];

  names(): string[] {
    return [...this.views.keys(), ...this.invalid.keys()]
      .filter((name) => ViewName.isValid(name))
      .sort((a, b) => a.localeCompare(b));
  }

  exists(_root: string, name: string): boolean {
    return this.views.has(name) || this.invalid.has(name);
  }

  read(_root: string, name: string): ViewRead {
    const messages = this.invalid.get(name);

    if (messages !== undefined) {
      return { ok: false, messages };
    }

    const view = this.views.get(name);

    if (view === undefined) {
      throw new Error(`no view file ${name}`);
    }

    return { ok: true, view };
  }

  text(_root: string, name: string): string {
    const raw = this.texts.get(name);

    if (raw !== undefined) {
      return raw;
    }

    const view = this.views.get(name);

    if (view === undefined) {
      throw new Error(`no view file ${name}`);
    }

    return `${JSON.stringify(view.document(), null, 2)}\n`;
  }

  write(_root: string, name: string, view: View): void {
    this.views.set(name, view);
    this.written.push(name);
  }

  rename(_root: string, from: string, to: string): void {
    const view = this.views.get(from);
    const messages = this.invalid.get(from);
    const raw = this.texts.get(from);

    if (view !== undefined) {
      this.views.set(to, view);
      this.views.delete(from);
    }

    if (messages !== undefined) {
      this.invalid.set(to, messages);
      this.invalid.delete(from);
    }

    if (raw !== undefined) {
      this.texts.set(to, raw);
      this.texts.delete(from);
    }

    this.renamed.push({ from, to });
  }

  remove(_root: string, name: string): void {
    this.views.delete(name);
    this.invalid.delete(name);
    this.removed.push(name);
  }
}
