import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { attachedCoreListeners } from "../app-harness";
import { appRoot, untilHolds } from "../roots";

const SCAN_CEILING_MS = 240_000;
const START_CEILING_MS = 30_000;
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

      const afterFirst = attachedCoreListeners();

      expect(afterFirst).toBeGreaterThan(0);
      expect(afterFirst).toBe(2);

      const second = await appRoot({ own: true });

      await opened(second, "the second app to open");

      expect(attachedCoreListeners()).toBe(afterFirst);
    },
    ISOLATION_TEST_TIMEOUT,
  );

  it(
    "events_from_the_second_service_do_not_reach_the_first_apps_view",
    async () => {
      const first = await appRoot({ own: true });

      await opened(first, "the first app to open");

      const second = await appRoot({ own: true });

      const host = await opened(second, "the second app to open");

      await untilHolds(
        second.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the second app's open scan to end",
      );

      const firstBefore = first.view.posted.length;
      const secondBefore = second.view.posted.length;

      host.run(null);

      await untilHolds(
        second.service,
        () => (second.view.posted.length > secondBefore ? true : undefined),
        START_CEILING_MS,
        "the second app's rescan to post its start",
      );

      await untilHolds(
        second.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the second app's scan to end",
      );

      expect(second.view.posted.length).toBeGreaterThan(secondBefore);
      expect(first.view.posted.length).toBe(firstBefore);
    },
    ISOLATION_TEST_TIMEOUT,
  );
});
