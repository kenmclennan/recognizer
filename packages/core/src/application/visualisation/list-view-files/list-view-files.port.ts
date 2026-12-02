import type { ViewRepository } from "../../../domain/visualisation/view.repository.js";
export interface ListViewFilesRequest {
  readonly root: string;
}

export interface ViewFileText {
  readonly name: string;
  readonly text: string;
}

export interface ViewFileListing {
  readonly views: ViewFileText[];
  readonly refused: string[];
}

export interface ListViewFiles {
  execute(request: ListViewFilesRequest): ViewFileListing;
}

export interface ListViewFilesPorts {
  readonly views: ViewRepository;
}
