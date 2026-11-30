import { describe, expect, it } from "vitest";
import { createWaiter } from "../look-until";

const turns = async (count = 5) => {
  for (let turn = 0; turn < count; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
};

const settled = (promise: Promise<void>) => {
  const state = { done: false };

  void promise.then(() => {
    state.done = true;
  });

  return state;
};

const fakeObserver = () => {
  const held: { notify: () => void } = { notify: () => {} };

  return {
    held,
    observe: (notify: () => void) => {
      held.notify = notify;
    },
  };
};

describe("the look waiter", () => {
  it("resolves without a signal when already ready", async () => {
    const { observe } = fakeObserver();
    const waiter = createWaiter(observe);
    const state = settled(waiter.until(() => true, "nothing"));

    await turns();

    expect(state.done).toBe(true);
  });

  it("checks again only when signalled", async () => {
    const { observe } = fakeObserver();
    const waiter = createWaiter(observe);
    let calls = 0;
    let flag = false;
    const state = settled(
      waiter.until(() => {
        calls += 1;

        return flag;
      }, "the flag"),
    );

    await turns();

    expect(calls).toBe(1);
    expect(state.done).toBe(false);

    flag = true;
    waiter.changed();
    await turns();

    expect(calls).toBe(2);
    expect(state.done).toBe(true);
  });

  it("resolves when the observer fires", async () => {
    const { observe, held } = fakeObserver();
    const waiter = createWaiter(observe);
    let flag = false;
    const state = settled(waiter.until(() => flag, "the node"));

    await turns();

    expect(state.done).toBe(false);

    flag = true;
    held.notify();
    await turns();

    expect(state.done).toBe(true);
  });

  it("resolves when changed is called", async () => {
    const { observe } = fakeObserver();
    const waiter = createWaiter(observe);
    let flag = false;
    const state = settled(waiter.until(() => flag, "the counter"));

    await turns();

    expect(state.done).toBe(false);

    flag = true;
    waiter.changed();
    await turns();

    expect(state.done).toBe(true);
  });

  it("rejects when the check throws", async () => {
    const { observe } = fakeObserver();
    const waiter = createWaiter(observe);
    let broken = false;
    const outcome = waiter
      .until(() => {
        if (broken) {
          throw new Error("boom");
        }

        return false;
      }, "the check")
      .then(
        () => "resolved",
        (error: Error) => error.message,
      );

    broken = true;
    waiter.changed();

    expect(await outcome).toBe("boom");
    expect(waiter.describePending()).toEqual([]);
  });

  it("names only the unresolved waiters", async () => {
    const { observe } = fakeObserver();
    const waiter = createWaiter(observe);
    let first = false;
    let second = false;

    void waiter.until(() => first, "the first");
    void waiter.until(
      () => second,
      "the second",
      () => "second detail",
    );

    expect(waiter.describePending()).toEqual([
      "the first",
      "the second :: second detail",
    ]);

    first = true;
    waiter.changed();
    await turns();

    expect(waiter.describePending()).toEqual(["the second :: second detail"]);

    second = true;
    waiter.changed();
    await turns();

    expect(waiter.describePending()).toEqual([]);
  });
});
