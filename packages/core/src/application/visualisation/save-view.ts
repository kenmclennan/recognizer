import type { View } from "../../domain/visualisation/view.js";
import { checkName } from "./internal/view-access.js";
import type { VisualisationPorts } from "./internal/visualisation-ports.js";

export interface SaveViewRequest {
  root: string;
  name: string | undefined;
  view: View;
}

export function saveView(
  ports: VisualisationPorts,
  request: SaveViewRequest,
): { view: string } {
  const name = checkName(request.name);

  ports.views.write(request.root, name, request.view);

  return { view: name };
}
