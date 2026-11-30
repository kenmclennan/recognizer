import type { VisualisationPorts } from "./internal/visualisation-ports.js";

export interface ListViewFilesRequest {
  root: string;
}

export interface ViewFileText {
  name: string;
  text: string;
}

export interface ViewFileListing {
  views: ViewFileText[];
  refused: string[];
}

export function listViewFiles(
  ports: VisualisationPorts,
  request: ListViewFilesRequest,
): ViewFileListing {
  const views: ViewFileText[] = [];
  const refused: string[] = [];

  for (const name of ports.views.names(request.root)) {
    try {
      views.push({ name, text: ports.views.text(request.root, name) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      refused.push(`${name}: ${message}`);
    }
  }

  return { views, refused };
}
