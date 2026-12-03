import {
  InvalidRequest,
  type RecentFolders,
  type RecentFoldersRepository,
} from "../../src/index.js";

export class FakeRecentFolders implements RecentFoldersRepository {
  value: unknown = null;
  text: string | null = null;
  unreadable = false;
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
      this.unreadable = false;
    } catch {
      this.value = null;
      this.unreadable = true;
    }
  }

  load(): unknown {
    if (this.unreadable) {
      throw new InvalidRequest(["the stored file is not valid JSON"]);
    }

    return structuredClone(this.value);
  }

  store(folders: RecentFolders): void {
    this.value = folders.list();
    this.text = null;
    this.unreadable = false;
    this.stores += 1;
  }
}
