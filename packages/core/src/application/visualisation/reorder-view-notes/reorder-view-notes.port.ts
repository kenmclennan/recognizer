import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface ReorderViewNotesRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly paths: string[];
}

export interface ReorderViewNotes {
  execute(request: ReorderViewNotesRequest): ViewMutation;
}

export interface ReorderViewNotesPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
