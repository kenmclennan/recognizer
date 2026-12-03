import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  ShowView,
  ShowViewPorts,
  ShowViewRequest,
  ViewShown,
} from "./show-view.port.js";

export class ShowViewUseCase implements ShowView {
  constructor(private readonly ports: ShowViewPorts) {}

  execute(request: ShowViewRequest): ViewShown {
    const name = ViewName.of(request.name);
    const root = RepositoryRoot.of(request.root);
    const view = this.ports.views.get(root, name);
    const repository = this.ports.freshRepository(root);
    const resolved = view.resolve(repository);

    return {
      name: name.value,
      view,
      resolved,
      warnings: [
        ...view.noteWarnings(),
        ...view.proposedWarnings(resolved, repository),
      ],
    };
  }
}
