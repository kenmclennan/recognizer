import { describe, expect, it } from "vitest";
import { disposeRoots, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { afterOpen } from "../rescan-support";

describe("a disposed in-process root", () => {
  it("routes no call from its app to the next root", async () => {
    const first = await inProcessAppRoot({});

    await afterOpen(first);

    const host = first.view.explorer()?.host;

    disposeRoots();

    const reached: string[] = [];
    const second = await inProcessAppRoot({
      record: (command, args) => {
        reached.push(command === "core_call" ? String(args.op) : command);
      },
    });

    await afterOpen(second);

    const before = reached.length;

    void host?.run(null);

    await untilHolds(second.service, () =>
      first.staleCalls().length > 0 || reached.length > before
        ? true
        : undefined,
    );

    expect(first.staleCalls()).not.toEqual([]);
    expect(reached.slice(before)).toEqual([]);
  });

  it("no longer writes the wall clock", async () => {
    const first = await inProcessAppRoot({ alignedWallClock: true });

    await afterOpen(first);
    await first.service.signal(120_000);

    disposeRoots();

    const second = await inProcessAppRoot({ alignedWallClock: true });

    await afterOpen(second);

    const at = Date.now();

    expect(at).toBe(second.io.timers.now());
    expect(first.io.timers.now()).toBeGreaterThan(at);

    await first.service.call("scan.status", { repository: first.repository });

    expect(Date.now()).toBe(at);
  });

  it("refuses a signal", async () => {
    const root = await inProcessAppRoot({});

    await afterOpen(root);

    const clock = root.io.timers.now();

    disposeRoots();

    await expect(root.service.signal(50)).rejects.toThrow(
      "the in-process root is disposed",
    );
    expect(root.io.timers.now()).toBe(clock);
  });

  it("ends a waiting loop without another round", async () => {
    const root = await inProcessAppRoot({});

    await afterOpen(root);

    let rounds = 0;
    const waiting = untilHolds(root.service, () => {
      rounds += 1;

      return rounds > 2 ? true : undefined;
    }).then(
      () => null,
      (error: unknown) => error,
    );

    disposeRoots();

    const ended = await waiting;

    expect(ended).toBeInstanceOf(Error);
    expect((ended as Error).message).toContain(
      "the in-process root is disposed",
    );
    expect(rounds).toBe(1);
  });
});
