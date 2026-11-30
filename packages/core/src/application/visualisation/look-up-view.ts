import { ViewName } from "../../domain/visualisation/view-name.js";
import type { VisualisationPorts } from "./internal/visualisation-ports.js";

export interface LookUpViewRequest {
  root: string;
  name: string;
}

export interface ViewLookup {
  valid: boolean;
  exists: boolean;
}

export function lookUpView(
  ports: VisualisationPorts,
  request: LookUpViewRequest,
): ViewLookup {
  if (!ViewName.isValid(request.name)) {
    return { valid: false, exists: false };
  }

  return {
    valid: true,
    exists: ports.views.exists(request.root, request.name),
  };
}
