import type { FileKind } from "../../../domain/file.js";
import type { Repository } from "../../../domain/repository.js";

export interface FoundFile {
  path: string;
  kind: FileKind;
}

export interface FoundMember {
  module: string;
  name: string;
  kind?: string;
  line?: number;
  exported: boolean;
}

export interface Matches {
  files: FoundFile[];
  members: FoundMember[];
}

export interface FindMatches {
  find(repository: Repository, text: string): Matches;
}
