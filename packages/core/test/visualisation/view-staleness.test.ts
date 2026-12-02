import { describe, expect, it } from "vitest";
import { hasStaleEntries, type View, viewStaleness } from "../../src/index.js";
import { repositoryWith, viewOf } from "./world.js";

const place = "shop/application/place.py";
const order = "shop/domain/order.py";
const store = "shop/ports/store.py";
const refund = "shop/application/refund.py";
const refunds = "shop/application/refunds.py";
const fresh = "shop/application/newcomer.py";

const original = () =>
  repositoryWith(
    [place, order, store, refund],
    [
      { from: place, to: order },
      { from: refund, to: order },
    ],
    { commit: "abc1234" },
  );

const derived = () =>
  repositoryWith(
    [place, order, store, refunds, fresh],
    [
      { from: refunds, to: order },
      { from: order, to: store },
      { from: fresh, to: order },
    ],
    { commit: "def5678" },
  );

const view = (steps: View["steps"], commit: string | null = "abc1234") =>
  viewOf(steps, { commit });

const picks = (...modules: string[]): View["steps"] =>
  modules.map((module) => ({ kind: "pick", module }));

describe("viewStaleness", () => {
  it("lists a missing pick with the rename git records", () => {
    const staleness = viewStaleness({
      view: view(picks(refund, place)),
      now: derived(),
      before: original(),
      renames: [{ from: refund, to: refunds }],
    });

    expect(staleness.missing).toEqual([
      { step: 1, kind: "pick", path: refund, renamedTo: refunds },
    ]);
  });

  it("reports removed and added relations among the view's modules and the newly relevant ones", () => {
    const staleness = viewStaleness({
      view: view(picks(place, order, store)),
      now: derived(),
      before: original(),
      renames: [],
    });

    expect(staleness.unavailable).toBeNull();
    expect(staleness.changed?.removed).toEqual([
      { from: place, to: order, kind: "depends" },
    ]);
    expect(staleness.changed?.added).toEqual([
      { from: order, to: store, kind: "depends" },
    ]);
    expect(staleness.newlyRelevant).toContain(fresh);
    expect(staleness.newlyRelevant).not.toContain(place);
  });

  it("is unknown, never healthy, when the earlier scan is unavailable", () => {
    const staleness = viewStaleness({
      view: view(picks(place)),
      now: derived(),
      before: null,
      renames: [],
    });

    expect(staleness.changed).toBeNull();
    expect(staleness.newlyRelevant).toBeNull();
    expect(staleness.unavailable).toBe("commit abc1234 could not be scanned");
    expect(hasStaleEntries(staleness)).toBe(true);
  });

  it("names why the earlier scan failed", () => {
    const staleness = viewStaleness({
      view: view(picks(place)),
      now: derived(),
      before: null,
      renames: [],
      reason: "retired config key",
    });

    expect(staleness.unavailable).toBe(
      "commit abc1234 could not be scanned: retired config key",
    );
  });

  it("keeps the view without a commit text when a reason is given", () => {
    const staleness = viewStaleness({
      view: view(picks(place), null),
      now: derived(),
      before: null,
      renames: [],
      reason: "ignored",
    });

    expect(staleness.unavailable).toBe("view has no commit");
  });

  it("ignores a reason when the earlier scan succeeded", () => {
    const staleness = viewStaleness({
      view: view(picks(place)),
      now: derived(),
      before: original(),
      renames: [],
      reason: "stale",
    });

    expect(staleness.unavailable).toBeNull();
  });

  it("names a view without a commit", () => {
    const staleness = viewStaleness({
      view: view(picks(place), null),
      now: derived(),
      before: null,
      renames: [],
    });

    expect(staleness.unavailable).toBe("view has no commit");
  });

  it("has empty sections when the view's commit is the current one", () => {
    const staleness = viewStaleness({
      view: view(picks(place, refund), "def5678"),
      now: derived(),
      before: null,
      renames: [],
    });

    expect(staleness.changed).toEqual({ removed: [], added: [] });
    expect(staleness.newlyRelevant).toEqual([]);
    expect(staleness.unavailable).toBeNull();
    expect(staleness.missing).toHaveLength(1);
  });

  it("lists a rename, a plain missing path and a missing path whose rename target is absent", () => {
    const staleness = viewStaleness({
      view: view(picks(refund, "shop/gone.py", "shop/moved.py", place)),
      now: derived(),
      before: original(),
      renames: [
        { from: refund, to: refunds },
        { from: "shop/moved.py", to: "shop/nowhere.py" },
      ],
    });

    expect(staleness.missing.map((m) => [m.path, m.renamedTo])).toEqual([
      [refund, refunds],
      ["shop/gone.py", null],
      ["shop/moved.py", null],
    ]);
  });

  it("lists only the unresolved picks of a partly resolving view, renamed only when the target exists", () => {
    const staleness = viewStaleness({
      view: view(picks(place, refund, "shop/moved.py")),
      now: derived(),
      before: original(),
      renames: [
        { from: refund, to: refunds },
        { from: "shop/moved.py", to: "shop/nowhere.py" },
      ],
    });

    expect(staleness.missing).toEqual([
      { step: 2, kind: "pick", path: refund, renamedTo: refunds },
      { step: 3, kind: "pick", path: "shop/moved.py", renamedTo: null },
    ]);
  });

  it("returns empty sections for a view at the scan's commit and unavailable for a view with no commit, both without an earlier scan", () => {
    const at = viewStaleness({
      view: view(picks(place), "def5678"),
      now: derived(),
      before: null,
      renames: [],
    });
    const none = viewStaleness({
      view: view(picks(place), null),
      now: derived(),
      before: null,
      renames: [],
    });

    expect(at).toEqual({
      missing: [],
      changed: { removed: [], added: [] },
      newlyRelevant: [],
      unavailable: null,
      stale: false,
    });
    expect(none.unavailable).toBe("view has no commit");
  });

  it("is stale exactly when the report has an entry", () => {
    const unchanged = viewStaleness({
      view: view(picks(place)),
      now: repositoryWith(
        [place, order, store, refund],
        [
          { from: place, to: order },
          { from: refund, to: order },
        ],
        { commit: "def5678" },
      ),
      before: original(),
      renames: [],
    });
    const present = viewStaleness({
      view: view(picks(place), "def5678"),
      now: derived(),
      before: null,
      renames: [],
    });
    const missing = viewStaleness({
      view: view(picks(refund), "def5678"),
      now: derived(),
      before: null,
      renames: [],
    });
    const unscanned = viewStaleness({
      view: view(picks(place)),
      now: derived(),
      before: null,
      renames: [],
    });

    expect(unchanged.missing).toEqual([]);
    expect(unchanged.changed).toEqual({ removed: [], added: [] });
    expect(unchanged.newlyRelevant).toEqual([]);
    expect(unchanged.unavailable).toBeNull();
    expect(
      [unchanged, present, missing, unscanned].map((report) => report.stale),
    ).toEqual([false, false, true, true]);
  });
});
