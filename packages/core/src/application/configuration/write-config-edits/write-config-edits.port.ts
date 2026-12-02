import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ConfigEdit {
  op: "set" | "unset" | "add-section";
  key: string;
  value?: string | null;
}

export interface WriteConfigEditsRequest {
  root: RepositoryRoot;
  edits: ConfigEdit[];
  baseHash: string;
}

export type WriteConfigEditsOutcome =
  | { status: "written"; text: string }
  | { status: "refused"; key: string | null; reason: string }
  | { status: "changed"; reason: string };

export interface WriteConfigEdits {
  execute(request: WriteConfigEditsRequest): WriteConfigEditsOutcome;
}
