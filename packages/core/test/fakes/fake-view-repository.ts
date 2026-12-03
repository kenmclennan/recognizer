import {
  InvalidRequest,
  type RepositoryRoot,
  type View,
  type ViewFile,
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

  names(): ViewName[] {
    return [...this.views.keys(), ...this.invalid.keys()]
      .sort((a, b) => a.localeCompare(b))
      .flatMap((name) => {
        const parsed = ViewName.parse(name);

        return parsed === null ? [] : [parsed];
      });
  }

  exists(_root: RepositoryRoot, viewName: ViewName): boolean {
    const name = viewName.value;

    return this.views.has(name) || this.invalid.has(name);
  }

  read(_root: RepositoryRoot, viewName: ViewName): ViewRead {
    const name = viewName.value;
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

  get(root: RepositoryRoot, viewName: ViewName): View {
    if (!this.exists(root, viewName)) {
      throw new InvalidRequest([`no such view: ${viewName.value}`]);
    }

    const read = this.read(root, viewName);

    if (!read.ok) {
      throw new InvalidRequest(read.messages);
    }

    return read.view;
  }

  file(_root: RepositoryRoot, viewName: ViewName): ViewFile {
    return { name: viewName, text: this.text(viewName.value) };
  }

  private text(name: string): string {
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

  write(_root: RepositoryRoot, viewName: ViewName, view: View): void {
    this.views.set(viewName.value, view);
    this.written.push(viewName.value);
  }

  rename(_root: RepositoryRoot, fromName: ViewName, toName: ViewName): void {
    const from = fromName.value;
    const to = toName.value;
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

  remove(_root: RepositoryRoot, viewName: ViewName): void {
    const name = viewName.value;

    this.views.delete(name);
    this.invalid.delete(name);
    this.removed.push(name);
  }
}
