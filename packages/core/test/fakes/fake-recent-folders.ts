import type {
  RecentFolders,
  RecentFoldersRepository,
} from "../../src/index.js";

export class FakeRecentFolders implements RecentFoldersRepository {
  value: unknown = null;
  text: string | null = null;
  stores = 0;

  static holding(value: unknown): FakeRecentFolders {
    const fake = new FakeRecentFolders();

    fake.value = value;

    return fake;
  }

  place(text: string): void {
    this.text = text;

    try {
      this.value = JSON.parse(text);
    } catch {
      this.value = null;
    }
  }

  load(): unknown {
    return structuredClone(this.value);
  }

  store(folders: RecentFolders): void {
    this.value = folders.list();
    this.text = null;
    this.stores += 1;
  }
}
