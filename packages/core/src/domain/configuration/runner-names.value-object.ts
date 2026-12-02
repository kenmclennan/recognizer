import { baseName } from "../path.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export class RunnerNames {
  private readonly used = new Map<string, number>();

  private constructor(
    private readonly root: RepositoryRoot,
    private readonly names: Set<string>,
  ) {}

  static of(root: RepositoryRoot, taken: ReadonlySet<string>): RunnerNames {
    return new RunnerNames(root, new Set(taken));
  }

  next(directory: string): string {
    const base = baseName(
      directory === "." ? this.root.value : directory,
    ).replace(/^src-/, "");
    let seen = (this.used.get(base) ?? 0) + 1;
    let name = seen === 1 ? base : `${base}-${seen}`;

    while (this.names.has(name)) {
      seen += 1;
      name = `${base}-${seen}`;
    }

    this.used.set(base, seen);
    this.names.add(name);

    return name;
  }
}
