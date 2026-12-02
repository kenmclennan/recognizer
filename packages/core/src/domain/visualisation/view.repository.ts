import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { View } from "./view.entity.js";
import type { ViewName } from "./view-name.value-object.js";

export type ViewRead =
  | { readonly ok: true; readonly view: View }
  | { readonly ok: false; readonly messages: string[] };

export interface ViewFile {
  readonly name: ViewName;
  readonly text: string;
}

export interface ViewRepository {
  names(root: RepositoryRoot): ViewName[];
  exists(root: RepositoryRoot, name: ViewName): boolean;
  read(root: RepositoryRoot, name: ViewName): ViewRead;
  get(root: RepositoryRoot, name: ViewName): View;
  file(root: RepositoryRoot, name: ViewName): ViewFile;
  write(root: RepositoryRoot, name: ViewName, view: View): void;
  rename(root: RepositoryRoot, from: ViewName, to: ViewName): void;
  remove(root: RepositoryRoot, name: ViewName): void;
}
