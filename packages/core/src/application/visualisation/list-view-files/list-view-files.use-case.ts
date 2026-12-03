import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ListViewFiles,
  ListViewFilesPorts,
  ListViewFilesRequest,
  ViewFileListing,
  ViewFileText,
} from "./list-view-files.port.js";

export class ListViewFilesUseCase implements ListViewFiles {
  constructor(private readonly ports: ListViewFilesPorts) {}

  execute(request: ListViewFilesRequest): ViewFileListing {
    const root = RepositoryRoot.of(request.root);
    const views: ViewFileText[] = [];
    const refused: string[] = [];

    for (const name of this.ports.views.names(root)) {
      try {
        const file = this.ports.views.file(root, name);

        views.push({ name: file.name.value, text: file.text });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        refused.push(`${name.value}: ${message}`);
      }
    }

    return { views, refused };
  }
}
