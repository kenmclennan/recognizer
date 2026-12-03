import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";

export interface NoteViewRequest {
  readonly root: RepositoryRoot;
  readonly name: string | undefined;
  readonly path: string;
  readonly text: string | undefined;
  readonly by: string | undefined;
  readonly remove: boolean;
  readonly after: string | undefined;
  readonly first: boolean;
}

export interface NoteView {
  execute(request: NoteViewRequest): ViewMutation;
}

export interface NoteViewPorts {
  readonly views: ViewRepository;
  freshRepository(root: RepositoryRoot): Repository;
}
