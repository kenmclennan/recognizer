const TOKEN = /\{\{|\}\}|\{([A-Za-z0-9_]*)\}|[{}]/g;

export class PlaceholderText {
  private constructor(private readonly text: string) {}

  static of(text: string): PlaceholderText {
    return new PlaceholderText(text);
  }

  filled(values: Record<string, string>): string | null {
    let broken = false;
    const result = this.text.replace(
      TOKEN,
      (token, name: string | undefined) => {
        if (token === "{{") {
          return "{";
        }

        if (token === "}}") {
          return "}";
        }

        if (name !== undefined && name in values) {
          return values[name] as string;
        }

        broken = true;

        return token;
      },
    );

    return broken ? null : result;
  }

  isWellFormed(): boolean {
    return this.filled({ up: "", slug: "" }) !== null;
  }

  holdsPlaceholder(): boolean {
    for (const match of this.text.matchAll(TOKEN)) {
      if (match[1] !== undefined) {
        return true;
      }
    }

    return false;
  }
}
