import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { View } from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewNotes } from "../../../domain/visualisation/view-notes.value-object.js";
import type {
  NoteView,
  NoteViewPorts,
  NoteViewRequest,
} from "./note-view.port.js";

export class NoteViewUseCase implements NoteView {
  constructor(private readonly ports: NoteViewPorts) {}

  execute(request: NoteViewRequest): ViewMutation {
    const root = RepositoryRoot.of(request.root);
    const name = ViewName.of(request.name);
    const view = this.ports.views.get(root, name);
    const repository = this.ports.freshRepository(root);
    const edit = this.edit(request, name, view, repository);

    if (edit.changed()) {
      this.ports.views.write(root, name, edit.after);
    }

    return edit.outcome(repository);
  }

  private edit(
    request: NoteViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const path = request.path;
    const notes = view.noteList();

    if (path.includes("#")) {
      throw new InvalidRequest([`notes stay at file level: ${path}`]);
    }

    const rawBy = request.by;

    if (request.remove) {
      const author = rawBy?.trim();
      const existing = notes.find((note) => note.module === path);

      if (existing === undefined) {
        throw new InvalidRequest([`no note on ${path}`]);
      }

      if (author !== undefined && existing.by !== author) {
        throw new InvalidRequest([
          `the note on ${path} is by ${existing.by}, not ${author}`,
        ]);
      }

      return new ViewEdit(
        name,
        view,
        view.withNotes(notes.filter((note) => note.module !== path)),
        `removed the note on ${path}`,
      );
    }

    const resolved = view.resolve(repository);

    if (!View.onView(resolved, path)) {
      throw new InvalidRequest([
        path.endsWith("/")
          ? `${path} has no file on the view`
          : `${path} is not on the view`,
      ]);
    }

    const text = (request.text as string).trim();
    const by = (rawBy ?? "agent").trim();

    if (text === "") {
      throw new InvalidRequest(["the note text must not be blank"]);
    }

    if (by === "" || by.length > 64) {
      throw new InvalidRequest([
        "--by must not be blank and is at most 64 characters",
      ]);
    }

    const entry = { module: path, text, by };
    const held = new ViewNotes(notes);
    const next =
      request.after !== undefined
        ? held.place(entry, { after: request.after })
        : request.first
          ? held.place(entry, "first")
          : held.append(entry);

    return new ViewEdit(
      name,
      view,
      view.withNotes(next),
      `set the note on ${path}`,
    );
  }
}
