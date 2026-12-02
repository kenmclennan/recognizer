import type { Principle } from "../principles.js";
import type { InstalledPlugin } from "./installed-plugin.entity.js";

export interface PrincipleSource {
  readonly name: string;
  readonly principles?: readonly Principle[];
}

export class PublishedPrinciples {
  constructor(private readonly sources: readonly PrincipleSource[]) {}

  static of(plugins: readonly InstalledPlugin[]): PublishedPrinciples {
    return new PublishedPrinciples(
      plugins
        .filter((plugin) => plugin.kind === "sensor")
        .map((plugin) => ({
          name: plugin.name,
          principles: plugin.manifest.principles,
        })),
    );
  }

  merged(): Principle[] {
    const sorted = [...this.sources].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    const seen = new Set<string>();
    const merged: Principle[] = [];

    for (const source of sorted) {
      for (const principle of source.principles ?? []) {
        if (!seen.has(principle.id)) {
          seen.add(principle.id);
          merged.push(principle);
        }
      }
    }

    return merged;
  }
}
