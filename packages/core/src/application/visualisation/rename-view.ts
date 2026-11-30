import { InvalidRequest } from "../../domain/invalid-request.js";
import { checkName } from "./internal/view-access.js";
import type { VisualisationPorts } from "./internal/visualisation-ports.js";

export interface RenameViewRequest {
  root: string;
  from: string | undefined;
  to: string | undefined;
}

export function renameView(
  ports: VisualisationPorts,
  request: RenameViewRequest,
): { from: string; to: string } {
  const from = checkName(request.from);
  const to = checkName(request.to);

  if (!ports.views.exists(request.root, from)) {
    throw new InvalidRequest([`no such view: ${from}`]);
  }

  if (ports.views.exists(request.root, to)) {
    throw new InvalidRequest([`view already exists: ${to}`]);
  }

  ports.views.rename(request.root, from, to);

  return { from, to };
}
