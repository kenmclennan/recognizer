import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface LookUpViewRequest {
  readonly root: string;
  readonly name: string;
}

export interface ViewLookup {
  readonly valid: boolean;
  readonly exists: boolean;
}

export interface LookUpView {
  execute(request: LookUpViewRequest): ViewLookup;
}

export interface LookUpViewPorts {
  readonly views: ViewRepository;
}
