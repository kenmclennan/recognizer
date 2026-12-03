export interface Ordered {
  readonly name: string;
  readonly display: string;
}

export class PluginOrder<T extends Ordered> {
  constructor(private readonly plugins: readonly T[]) {}

  sorted(): T[] {
    return [...this.plugins].sort((a, b) => this.compare(a, b));
  }

  private compare(a: Ordered, b: Ordered): number {
    return (
      a.display.toLowerCase().localeCompare(b.display.toLowerCase()) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    );
  }
}
