import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export class ScanSeeding {
  private readonly refused = new Map<string, RepositoryRoot>();
  private readonly offered = new Set<string>();

  offer(root: RepositoryRoot): boolean {
    if (this.offered.has(root.value)) {
      return false;
    }

    this.offered.add(root.value);

    return true;
  }

  record(root: RepositoryRoot, seeded: boolean): void {
    if (seeded) {
      this.refused.delete(root.value);
    } else {
      this.refused.set(root.value, root);
    }
  }

  due(watched: (root: RepositoryRoot) => boolean): RepositoryRoot[] {
    const due = [...this.refused.values()].filter(watched);

    for (const root of due) {
      this.refused.delete(root.value);
    }

    return due;
  }
}
