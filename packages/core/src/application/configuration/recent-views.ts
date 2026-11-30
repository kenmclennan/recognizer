import type { RecentViewsRepository } from "../../domain/configuration/recent-views-repository.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import { ViewName } from "../../domain/visualisation/view-name.js";

export const RECENT_VIEW_LIMIT = 5;

function loadedViews(
  repository: RecentViewsRepository,
): Record<string, string[]> {
  const loaded = repository.load();

  if (typeof loaded !== "object" || loaded === null || Array.isArray(loaded)) {
    return {};
  }

  const all = loaded as Record<string, unknown>;

  for (const list of Object.values(all)) {
    if (
      !Array.isArray(list) ||
      !list.every((entry) => typeof entry === "string")
    ) {
      return {};
    }
  }

  return all as Record<string, string[]>;
}

export function readRecentViews(
  repository: RecentViewsRepository,
  folder: string,
): string[] {
  const all = loadedViews(repository);

  return all[folder] ?? [];
}

export function recordRecentView(
  repository: RecentViewsRepository,
  folder: string,
  name: string,
): void {
  if (!ViewName.isValid(name)) {
    throw new InvalidRequest([
      `${JSON.stringify(name)} is not a valid view name`,
    ]);
  }

  const all = loadedViews(repository);
  const held = all[folder] ?? [];

  all[folder] = [name, ...held.filter((entry) => entry !== name)].slice(
    0,
    RECENT_VIEW_LIMIT,
  );

  const sorted: Record<string, string[]> = {};

  for (const [key, list] of Object.entries(all).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    sorted[key] = list;
  }

  repository.store(sorted);
}
