import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ScanContents } from "../../../domain/visualisation/scan-contents.specification.js";
import {
  View,
  type ViewStep,
} from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  FoldView,
  FoldViewPorts,
  FoldViewRequest,
} from "./fold-view.port.js";

export class FoldViewUseCase implements FoldView {
  constructor(private readonly ports: FoldViewPorts) {}

  execute(request: FoldViewRequest): ViewMutation {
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
    request: FoldViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const folder = View.folderOf(request.folder);

    new ScanContents(repository).requireFolder(folder);

    const step: ViewStep = { kind: "fold", folder };

    return new ViewEdit(
      name,
      view,
      view.withStep(step),
      `added ${View.describeStep(step)}`,
    );
  }
}
