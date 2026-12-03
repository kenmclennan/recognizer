export interface PlaceholderDeclaration {
  readonly pattern?: string;
  readonly values?: string[];
  readonly description: string;
}

export class PlaceholderSet {
  constructor(
    private readonly declared: Record<string, PlaceholderDeclaration> = {},
  ) {}

  names(): string[] {
    return Object.keys(this.declared);
  }

  has(name: string): boolean {
    return this.declared[name] !== undefined;
  }

  pattern(name: string): RegExp | null {
    const declaration = this.declared[name];

    return declaration === undefined
      ? null
      : PlaceholderSet.compile(declaration);
  }

  patterns(): Record<string, string> {
    return Object.fromEntries(
      Object.entries(this.declared).map(([name, declaration]) => [
        name,
        PlaceholderSet.source(declaration),
      ]),
    );
  }

  uncompilable(): string[] {
    return Object.entries(this.declared)
      .filter(
        ([, declaration]) =>
          declaration.pattern !== undefined &&
          PlaceholderSet.compile(declaration) === null,
      )
      .map(([name]) => name);
  }

  private static compile(declaration: PlaceholderDeclaration): RegExp | null {
    const source = PlaceholderSet.source(declaration);

    try {
      return new RegExp(source);
    } catch {
      return null;
    }
  }

  private static source(declaration: PlaceholderDeclaration): string {
    return (
      declaration.pattern ??
      `^(${(declaration.values ?? []).map(PlaceholderSet.escaped).join("|")})$`
    );
  }

  private static escaped(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
}
