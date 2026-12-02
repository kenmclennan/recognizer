import type { Git } from "../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";

const DEFAULT_AUTHOR = "Me";
const AUTHOR_LIMIT = 64;

export function readViewAuthor(ports: { git: Git }, root: string): string {
  const name = ports.git.userName(RepositoryRoot.of(root))?.trim() ?? "";

  return name === ""
    ? DEFAULT_AUTHOR
    : [...name].slice(0, AUTHOR_LIMIT).join("");
}
