import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type AddForbidOutcome =
  | { status: "added" }
  | { status: "duplicate" }
  | { status: "invalid-yaml"; message: string }
  | { status: "refused"; reason: string };

export interface AddForbidRequest {
  root: RepositoryRoot;
  from: string[];
  to: string[];
}

export interface AddForbid {
  execute(request: AddForbidRequest): AddForbidOutcome;
}
