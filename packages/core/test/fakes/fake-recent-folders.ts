import {
  RecentFolders,
  type RecentFoldersRepository,
} from "../../src/index.js";
import { HeldJson } from "./held-json.js";

export class FakeRecentFolders
  extends HeldJson
  implements RecentFoldersRepository
{
  static holding(value: unknown): FakeRecentFolders {
    const fake = new FakeRecentFolders();

    fake.value = value;

    return fake;
  }

  load(): RecentFolders {
    return this.loadAs(
      (json) => RecentFolders.fromJson(json),
      RecentFolders.of([]),
    );
  }

  store(folders: RecentFolders): void {
    this.stored(folders.list());
  }
}
