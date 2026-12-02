export interface RecentFoldersRepository {
  load(): unknown;
  store(list: string[]): void;
}
