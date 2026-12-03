import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface RenameViewRequest {
  readonly root: string;
  readonly from: string | undefined;
  readonly to: string | undefined;
}

export interface ViewRenamed {
  readonly from: string;
  readonly to: string;
}

export interface RenameView {
  execute(request: RenameViewRequest): ViewRenamed;
}

export interface RenameViewPorts {
  readonly views: ViewRepository;
}
