export type ScoredEdge = readonly [number, number, number];

export class UnitFamilies {
  constructor(readonly edges: readonly ScoredEdge[]) {}

  all(): [number[], number][] {
    const parent = new Map<number, number>();

    const find = (start: number): number => {
      let node = start;

      if (!parent.has(node)) {
        parent.set(node, node);
      }

      while (parent.get(node) !== node) {
        const up = parent.get(node) as number;
        const grand = parent.get(up) as number;

        parent.set(node, grand);
        node = grand;
      }

      return node;
    };

    for (const [i, j] of this.edges) {
      parent.set(find(i), find(j));
    }

    const members = new Map<number, Set<number>>();
    const lowest = new Map<number, number>();

    for (const [i, j, score] of this.edges) {
      const root = find(i);
      const set = members.get(root) ?? new Set<number>();

      set.add(i);
      set.add(j);
      members.set(root, set);
      lowest.set(root, Math.min(lowest.get(root) ?? score, score));
    }

    return [...members].map(([root, nodes]) => [
      [...nodes].sort((a, b) => a - b),
      lowest.get(root) as number,
    ]);
  }
}
