import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { attachedCoreListeners } from "../app-harness";
import { appRoot, untilHolds } from "../roots";

const SCAN_CEILING_MS = 240_000;
const ISOLATION_TEST_TIMEOUT = scaledTimeout(SCAN_CEILING_MS) * 2;

async function opened(
  root: Awaited<ReturnType<typeof appRoot>>,
  label: string,
) {
  return untilHolds(
    root.service,
    () => root.view.explorer()?.host,
    SCAN_CEILING_MS,
    label,
  );
}

describe("two apps built in one test", () => {
  it(
    "each_app_composed_in_one_test_attaches_its_own_two_core_event_listeners",
    async () => {
      const first = await appRoot({ own: true });

      await opened(first, "the first app to open");

      expect(attachedCoreListeners(first.bridge)).toBe(2);

      const second = await appRoot({ own: true });

      await opened(second, "the second app to open");

      expect(second.bridge).not.toBe(first.bridge);
      expect(attachedCoreListeners(first.bridge)).toBe(2);
      expect(attachedCoreListeners(second.bridge)).toBe(2);
    },
    ISOLATION_TEST_TIMEOUT,
  );
});
