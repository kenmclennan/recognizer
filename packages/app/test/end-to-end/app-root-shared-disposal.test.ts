import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { appRoot } from "../roots";

let held: Awaited<ReturnType<typeof appRoot>> | undefined;

describe("a shared-service app root after its test", () => {
  it(
    "answers signals while its test runs",
    async () => {
      held = await appRoot({});

      await expect(held.service.signal(0)).resolves.toBeUndefined();
    },
    scaledTimeout(240_000),
  );

  it("refuses a signal once its test has finished", async () => {
    expect(held).toBeDefined();

    await expect(held?.service.signal(50)).rejects.toThrow(
      "the app root is disposed",
    );
  });
});
