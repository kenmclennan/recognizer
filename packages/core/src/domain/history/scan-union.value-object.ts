import type { File } from "../file.js";
import { Repository } from "../repository.js";

export class ScanUnion {
  private constructor(
    private readonly head: Repository,
    private readonly base: Repository | null,
    private readonly removed: readonly string[],
  ) {}

  static of(
    head: Repository,
    base: Repository | null,
    removed: readonly string[],
  ): ScanUnion {
    return new ScanUnion(head, base, removed);
  }

  repository(): Repository {
    const { head, base, removed } = this;

    if (base === null || removed.length === 0) {
      return head;
    }

    const gone = new Set(removed);
    const present = new Set(head.files.map((file) => file.path));
    const modules = new Map<string, File>();

    for (const file of base.files) {
      if (gone.has(file.path) && !present.has(file.path)) {
        modules.set(file.path, file);
      }
    }

    if (modules.size === 0) {
      return head;
    }

    const inUnion = (id: string) => present.has(id) || modules.has(id);
    const dependencies = base.dependencies.filter(
      (edge) =>
        (modules.has(edge.from) || modules.has(edge.to)) &&
        inUnion(edge.from) &&
        inUnion(edge.to),
    );

    return Repository.join([
      head,
      Repository.of({ files: [...modules.values()], dependencies }),
    ]);
  }
}
