import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  LookUpView,
  LookUpViewPorts,
  LookUpViewRequest,
  ViewLookup,
} from "./look-up-view.port.js";

export class LookUpViewUseCase implements LookUpView {
  constructor(private readonly ports: LookUpViewPorts) {}

  execute(request: LookUpViewRequest): ViewLookup {
    const name = ViewName.parse(request.name);

    if (name === null) {
      return { valid: false, exists: false };
    }

    return {
      valid: true,
      exists: this.ports.views.exists(RepositoryRoot.of(request.root), name),
    };
  }
}
