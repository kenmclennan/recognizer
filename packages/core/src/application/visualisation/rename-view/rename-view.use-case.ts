import { InvalidRequest } from "../../../domain/invalid-request.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  RenameView,
  RenameViewPorts,
  RenameViewRequest,
  ViewRenamed,
} from "./rename-view.port.js";

export class RenameViewUseCase implements RenameView {
  constructor(private readonly ports: RenameViewPorts) {}

  execute(request: RenameViewRequest): ViewRenamed {
    const from = ViewName.of(request.from);
    const to = ViewName.of(request.to);
    const root = RepositoryRoot.of(request.root);

    if (!this.ports.views.exists(root, from)) {
      throw new InvalidRequest([`no such view: ${from.value}`]);
    }

    if (this.ports.views.exists(root, to)) {
      throw new InvalidRequest([`view already exists: ${to.value}`]);
    }

    this.ports.views.rename(root, from, to);

    return { from: from.value, to: to.value };
  }
}
