import type { DescriberRef } from "../../../domain/describing/describer-ref.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface CheckDescriptionsRequest {
  root: RepositoryRoot;
  repository: Repository;
  describer: DescriberRef;
  names: string[];
}

export interface DescriptionRow {
  module: string;
  status: "current" | "out-of-date" | "missing" | "unreadable";
  line: string | null;
  reasons: readonly ("source" | "describer" | "version")[];
}

export interface DescriptionsCheck {
  ok: boolean;
  counts: {
    current: number;
    outOfDate: number;
    missing: number;
    unreadable: number;
  };
  modules: DescriptionRow[];
  gone: string[];
}

export interface CheckDescriptions {
  check(request: CheckDescriptionsRequest): DescriptionsCheck;
}
