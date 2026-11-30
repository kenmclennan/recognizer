import type { FileKind } from "../../domain/file.js";
import type { Repository } from "../../domain/repository.js";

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

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function findMatches(repository: Repository, text: string): Matches {
  const needle = text.toLowerCase();
  const files: FoundFile[] = [];
  const members: FoundMember[] = [];
  const seen = new Set<string>();

  for (const file of repository.files) {
    if (seen.has(file.path)) {
      continue;
    }

    seen.add(file.path);

    if (file.path.toLowerCase().includes(needle)) {
      files.push({ path: file.path, kind: file.kind });
    }

    for (const member of file.members) {
      if (member.name.toLowerCase().includes(needle)) {
        members.push({
          module: file.path,
          name: member.name,
          kind: member.kind,
          line: member.line,
          exported: member.exported,
        });
      }
    }
  }

  files.sort((a, b) => compare(a.path, b.path));
  members.sort(
    (a, b) => compare(a.module, b.module) || (a.line ?? 0) - (b.line ?? 0),
  );

  return { files, members };
}
