import { describe, expect, it } from "vitest";
import { ScanSeedingService } from "../../src/index.js";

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

const counting = (attempt: (root: string) => Promise<boolean>) => {
  let calls = 0;

  return {
    attempt: async (root: string) => {
      calls += 1;

      return attempt(root);
    },
    count: () => calls,
  };
};

describe("ScanSeeding", () => {
  it("a_refused_root_is_retryable_once", async () => {
    const seeding = new ScanSeedingService(scripted(false));

    await seeding.seed("/r");

    expect(seeding.retryable(() => true)).toEqual(["/r"]);
    expect(seeding.retryable(() => true)).toEqual([]);
  });

  it("an_accepted_seed_is_not_retryable", async () => {
    const refusedThenAccepted = new ScanSeedingService(scripted(false, true));

    await refusedThenAccepted.seed("/r");
    await refusedThenAccepted.seed("/r");

    expect(refusedThenAccepted.retryable(() => true)).toEqual([]);

    const accepted = new ScanSeedingService(scripted(true));

    await accepted.seed("/r");

    expect(accepted.retryable(() => true)).toEqual([]);
  });

  it("a_refused_root_that_is_not_watched_stays_refused", async () => {
    const seeding = new ScanSeedingService(scripted(false, false));

    await seeding.seed("/a");
    await seeding.seed("/b");

    expect(seeding.retryable((root) => root === "/a")).toEqual(["/a"]);
    expect(seeding.retryable(() => true)).toEqual(["/b"]);
  });

  it("a_throwing_attempt_leaves_the_refusal_as_it_was", async () => {
    const failure = new Error("boom");
    const seeding = new ScanSeedingService(scripted(false, failure));

    await seeding.seed("/r");

    expect(seeding.retryable(() => true)).toEqual(["/r"]);
    await expect(seeding.seed("/r")).rejects.toBe(failure);
    expect(seeding.retryable(() => true)).toEqual([]);

    const unretried = new ScanSeedingService(scripted(false, failure));

    await unretried.seed("/r");
    await expect(unretried.seed("/r")).rejects.toBe(failure);

    expect(unretried.retryable(() => true)).toEqual(["/r"]);
  });

  it("retryable_returns_roots_in_refusal_order", async () => {
    const seeding = new ScanSeedingService(scripted(false, false));

    await seeding.seed("/b");
    await seeding.seed("/a");

    expect(seeding.retryable(() => true)).toEqual(["/b", "/a"]);
  });

  it("a_watched_root_is_seeded_once", async () => {
    const counted = counting(scripted(true));
    const seeding = new ScanSeedingService(counted.attempt);

    expect(await seeding.watched("/r")).toBe(true);
    expect(await seeding.watched("/r")).toBe(false);
    expect(counted.count()).toBe(1);
  });

  it("a_refused_first_watch_is_not_seeded_by_a_later_watch", async () => {
    const counted = counting(scripted(false, true));
    const seeding = new ScanSeedingService(counted.attempt);

    expect(await seeding.watched("/r")).toBe(false);
    expect(await seeding.watched("/r")).toBe(false);
    expect(counted.count()).toBe(1);
    expect(seeding.retryable(() => true)).toEqual(["/r"]);
  });

  it("a_throwing_first_watch_is_not_seeded_again", async () => {
    const failure = new Error("boom");
    const counted = counting(scripted(failure));
    const seeding = new ScanSeedingService(counted.attempt);

    await expect(seeding.watched("/r")).rejects.toBe(failure);
    expect(await seeding.watched("/r")).toBe(false);
    expect(counted.count()).toBe(1);
    expect(seeding.retryable(() => true)).toEqual([]);
  });

  it("watching_is_once_per_root", async () => {
    const counted = counting(scripted(true, true));
    const seeding = new ScanSeedingService(counted.attempt);

    expect(await seeding.watched("/a")).toBe(true);
    expect(await seeding.watched("/b")).toBe(true);
    expect(counted.count()).toBe(2);
    expect(await seeding.watched("/a")).toBe(false);
    expect(counted.count()).toBe(2);
  });

  it("concurrent_watches_seed_once", async () => {
    let release: (answer: boolean) => void = () => undefined;
    let calls = 0;
    const seeding = new ScanSeedingService(() => {
      calls += 1;

      return new Promise<boolean>((resolve) => {
        release = resolve;
      });
    });

    const both = Promise.all([seeding.watched("/r"), seeding.watched("/r")]);

    release(true);

    expect(await both).toEqual([true, false]);
    expect(calls).toBe(1);
  });

  it("a_retry_after_a_first_watch_still_attempts", async () => {
    const counted = counting(scripted(false, true));
    const seeding = new ScanSeedingService(counted.attempt);

    await seeding.watched("/r");

    expect(await seeding.seed("/r")).toBe(true);
    expect(counted.count()).toBe(2);
  });
});
