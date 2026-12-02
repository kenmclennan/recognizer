import { posix } from "node:path";
import { DOMAIN, sorted, sourceFiles } from "./source-tree.js";

export function domainFolders(repositoryRoot: string): string[] {
  const paths = sourceFiles(repositoryRoot, [DOMAIN]).map((file) => file.path);
  const uses = new Map<string, number>();

  for (const path of paths) {
    const name = posix.basename(path);

    uses.set(name, (uses.get(name) ?? 0) + 1);
  }

  return sorted(
    paths.flatMap((path) => {
      const name = posix.basename(path);

      return [
        ...(posix.dirname(path) === DOMAIN
          ? [`${path}: at the domain root`]
          : []),
        ...((uses.get(name) ?? 0) > 1
          ? [`${path}: basename ${name} also used elsewhere in domain/`]
          : []),
      ];
    }),
  );
}
