import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadViewAuthor } from "./read-view-author.port.js";

export class ReadViewAuthorUseCase implements ReadViewAuthor {
  private static readonly DEFAULT_AUTHOR = "Me";
  private static readonly AUTHOR_LIMIT = 64;

  constructor(private readonly git: Git) {}

  execute(root: RepositoryRoot): string {
    const name = this.git.userName(root)?.trim() ?? "";

    return name === ""
      ? ReadViewAuthorUseCase.DEFAULT_AUTHOR
      : [...name].slice(0, ReadViewAuthorUseCase.AUTHOR_LIMIT).join("");
  }
}
