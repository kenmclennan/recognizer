export interface RecentViewsRepository {
  load(): unknown;
  store(all: Record<string, string[]>): void;
}
