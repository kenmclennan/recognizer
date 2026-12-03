import { InvalidRequest } from "../invalid-request.js";
import { ViewName } from "../visualisation/view-name.value-object.js";

export class RecentViews {
  static readonly LIMIT = 5;

  private constructor(
    private readonly byFolder: ReadonlyMap<string, readonly string[]>,
  ) {}

  static empty(): RecentViews {
    return new RecentViews(new Map());
  }

  static fromJson(value: unknown): RecentViews | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }

    const byFolder = new Map<string, readonly string[]>();

    for (const [folder, list] of Object.entries(value)) {
      if (
        !Array.isArray(list) ||
        !list.every((entry) => typeof entry === "string")
      ) {
        return null;
      }

      byFolder.set(folder, list);
    }

    return new RecentViews(byFolder);
  }

  of(folder: string): string[] {
    return [...(this.byFolder.get(folder) ?? [])];
  }

  recorded(folder: string, name: string): RecentViews {
    if (!ViewName.isValid(name)) {
      throw new InvalidRequest([
        `${JSON.stringify(name)} is not a valid view name`,
      ]);
    }

    const byFolder = new Map(this.byFolder);

    byFolder.set(
      folder,
      [name, ...this.of(folder).filter((entry) => entry !== name)].slice(
        0,
        RecentViews.LIMIT,
      ),
    );

    return new RecentViews(byFolder);
  }

  json(): Record<string, string[]> {
    const sorted: Record<string, string[]> = {};

    for (const folder of [...this.byFolder.keys()].sort()) {
      sorted[folder] = this.of(folder);
    }

    return sorted;
  }
}
