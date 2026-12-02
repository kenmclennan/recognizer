import type { View } from "../../../domain/visualisation/view.entity.js";
import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";

export interface SaveViewRequest {
  readonly root: string;
  readonly name: string | undefined;
  readonly view: View;
}

export interface ViewSaved {
  readonly view: string;
}

export interface SaveView {
  execute(request: SaveViewRequest): ViewSaved;
}

export interface SaveViewPorts {
  readonly views: ViewRepository;
}
