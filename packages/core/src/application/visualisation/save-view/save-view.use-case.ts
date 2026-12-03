import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  SaveView,
  SaveViewPorts,
  SaveViewRequest,
  ViewSaved,
} from "./save-view.port.js";

export class SaveViewUseCase implements SaveView {
  constructor(private readonly ports: SaveViewPorts) {}

  execute(request: SaveViewRequest): ViewSaved {
    const name = ViewName.of(request.name);

    this.ports.views.write(RepositoryRoot.of(request.root), name, request.view);

    return { view: name.value };
  }
}
