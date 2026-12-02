import type { ResponsibilityStateView } from "../../../domain/describing/responsibilities.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ResponsibilityStatesView {
  states: Record<string, ResponsibilityStateView>;
  describedAtMs: number | null;
}

export interface ReadResponsibilityStates {
  read(request: {
    root: RepositoryRoot;
    modules: string[];
  }): ResponsibilityStatesView;
}
