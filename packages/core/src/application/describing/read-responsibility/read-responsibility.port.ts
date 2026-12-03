import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadResponsibilityRequest {
  root: RepositoryRoot;
  repository: Repository;
  id: string;
}

export interface ResponsibilityRead {
  status: "current" | "out-of-date" | "missing" | "unchecked";
  line: string | null;
}

export interface ReadResponsibility {
  read(request: ReadResponsibilityRequest): ResponsibilityRead;
}
