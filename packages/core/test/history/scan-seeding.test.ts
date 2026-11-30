import { describe, expect, it } from "vitest";
import { ScanSeeding } from "../../src/index.js";

const scripted = (...answers: (boolean | Error)[]) => {
  const queue = [...answers];

  return async () => {
    const next = queue.shift();

    if (next instanceof Error) {
      throw next;
    }

    return next ?? false;
  };
};

describe("ScanSeeding", () => {
  it("a_refused_root_is_retryable_once", async () => {
    const seeding = new ScanSeeding(scripted(false));

    await seeding.seed("/r");

    expect(seeding.retryable(() => true)).toEqual(["/r"]);
    expect(seeding.retryable(() => true)).toEqual([]);
  });

  it("an_accepted_seed_is_not_retryable", async () => {
    const refusedThenAccepted = new ScanSeeding(scripted(false, true));

    await refusedThenAccepted.seed("/r");
    await refusedThenAccepted.seed("/r");

    expect(refusedThenAccepted.retryable(() => true)).toEqual([]);

    const accepted = new ScanSeeding(scripted(true));

    await accepted.seed("/r");

    expect(accepted.retryable(() => true)).toEqual([]);
  });

  it("a_refused_root_that_is_not_watched_stays_refused", async () => {
    const seeding = new ScanSeeding(scripted(false, false));

    await seeding.seed("/a");
    await seeding.seed("/b");

    expect(seeding.retryable((root) => root === "/a")).toEqual(["/a"]);
    expect(seeding.retryable(() => true)).toEqual(["/b"]);
  });

  it("a_throwing_attempt_leaves_the_refusal_as_it_was", async () => {
    const failure = new Error("boom");
    const seeding = new ScanSeeding(scripted(false, failure));

    await seeding.seed("/r");

    expect(seeding.retryable(() => true)).toEqual(["/r"]);
    await expect(seeding.seed("/r")).rejects.toBe(failure);
    expect(seeding.retryable(() => true)).toEqual([]);

    const unretried = new ScanSeeding(scripted(false, failure));

    await unretried.seed("/r");
    await expect(unretried.seed("/r")).rejects.toBe(failure);

    expect(unretried.retryable(() => true)).toEqual(["/r"]);
  });

  it("retryable_returns_roots_in_refusal_order", async () => {
    const seeding = new ScanSeeding(scripted(false, false));

    await seeding.seed("/b");
    await seeding.seed("/a");

    expect(seeding.retryable(() => true)).toEqual(["/b", "/a"]);
  });
});
