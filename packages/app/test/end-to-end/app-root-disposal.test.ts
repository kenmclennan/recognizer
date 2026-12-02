import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { appRoot, disposeRoots, untilHolds } from "../roots";

const OWN_SERVICE_TIMEOUT = scaledTimeout(240_000) * 2;

describe("a disposed app root", () => {
  it(
    "refuses a signal",
    async () => {
      const root = await appRoot({ own: true });

      await expect(root.service.signal(0)).resolves.toBeUndefined();

      disposeRoots();

      await expect(root.service.signal(50)).rejects.toThrow(
        "the app root is disposed",
      );
    },
    OWN_SERVICE_TIMEOUT,
  );

  it(
    "ends a waiting loop without another round",
    async () => {
      const root = await appRoot({ own: true });
      let rounds = 0;
      const find = () => {
        rounds += 1;

        return rounds > 2 ? true : undefined;
      };

      const waiting = untilHolds(root.service, find).then(
        () => null,
        (error: unknown) => error,
      );

      disposeRoots();

      const outcome = await waiting;

      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toContain("the app root is disposed");
      expect(rounds).toBe(1);
    },
    OWN_SERVICE_TIMEOUT,
  );
});
