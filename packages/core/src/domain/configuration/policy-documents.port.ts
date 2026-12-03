import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type PolicyDocumentRead =
  | { readonly ok: true; readonly document: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly reason: string };

export interface PolicyDocuments {
  read(root: RepositoryRoot): PolicyDocumentRead;
}
