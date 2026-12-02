import { InvalidRequest } from "../../../domain/invalid-request.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { View } from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewNotes } from "../../../domain/visualisation/view-notes.value-object.js";
import type {
  ReorderViewNotes,
  ReorderViewNotesPorts,
  ReorderViewNotesRequest,
} from "./reorder-view-notes.port.js";

export class ReorderViewNotesUseCase implements ReorderViewNotes {
  constructor(private readonly ports: ReorderViewNotesPorts) {}

  execute(request: ReorderViewNotesRequest): ViewMutation {
    const root = RepositoryRoot.of(request.root);
    const name = ViewName.of(request.name);
    const view = this.ports.views.get(root, name);
    const repository = this.ports.freshRepository(root);
    const edit = this.edit(request, name, view);

    if (edit.changed()) {
      this.ports.views.write(root, name, edit.after);
    }

    return edit.outcome(repository);
  }

  private edit(
    request: ReorderViewNotesRequest,
    name: ViewName,
    view: View,
  ): ViewEdit {
    const notes = view.noteList();

    if (notes.length === 0) {
      throw new InvalidRequest(["no notes to reorder"]);
    }

    return new ViewEdit(
      name,
      view,
      view.withNotes(new ViewNotes(notes).reorder(request.paths)),
      "reordered the notes",
    );
  }
}
