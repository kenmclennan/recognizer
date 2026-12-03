import { InvalidRequest } from "../../../domain/invalid-request.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  RemoveView,
  RemoveViewPorts,
  RemoveViewRequest,
  ViewRemoved,
} from "./remove-view.port.js";

export class RemoveViewUseCase implements RemoveView {
  constructor(private readonly ports: RemoveViewPorts) {}

  execute(request: RemoveViewRequest): ViewRemoved {
    const name = ViewName.of(request.name);
    const root = request.root;

    if (!this.ports.views.exists(root, name)) {
      throw new InvalidRequest([`no such view: ${name.value}`]);
    }

    this.ports.views.remove(root, name);

    return { view: name.value, removed: true };
  }
}
