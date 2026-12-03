import { RecentViews, type RecentViewsRepository } from "../../src/index.js";
import { HeldJson } from "./held-json.js";

export class FakeRecentViews extends HeldJson implements RecentViewsRepository {
  static holding(value: unknown): FakeRecentViews {
    const fake = new FakeRecentViews();

    fake.value = value;

    return fake;
  }

  load(): RecentViews {
    return this.loadAs(
      (json) => RecentViews.fromJson(json),
      RecentViews.empty(),
    );
  }

  store(views: RecentViews): void {
    this.stored(views.json());
  }
}
