import type { Repository } from "../../../domain/repository.js";
import type {
  FindMatches,
  FoundFile,
  FoundMember,
  Matches,
} from "./find-matches.port.js";

export class FindMatchesUseCase implements FindMatches {
  find(repository: Repository, text: string): Matches {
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

    files.sort((a, b) => this.compare(a.path, b.path));
    members.sort(
      (a, b) =>
        this.compare(a.module, b.module) || (a.line ?? 0) - (b.line ?? 0),
    );

    return { files, members };
  }

  private compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
