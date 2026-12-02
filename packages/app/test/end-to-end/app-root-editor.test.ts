import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { appRoot, bridge, untilHolds } from "../roots";

const SCAN_CEILING_MS = 240_000;

describe("the explorer's open-in-editor action through appRoot", () => {
  it(
    "goes to the root's own bridge",
    async () => {
      const root = await appRoot({ own: true });
      const own: string[] = [];
      const shared: string[] = [];
      const answer = root.bridge.invoke;
      const sharedAnswer = bridge.invoke;

      root.bridge.invoke = async (command, args = {}) => {
        if (command === "open_in_editor") {
          own.push(command);

          return undefined;
        }

        return answer(command, args);
      };

      bridge.invoke = async (command, args) => {
        shared.push(command);

        return sharedAnswer(command, args);
      };

      try {
        await untilHolds(
          root.service,
          () => root.view.loaded() ?? undefined,
          SCAN_CEILING_MS,
        );

        root.view.explorer()?.select({ kind: "module", id: "api/src/a.ts" });
        root.app.openSelectedInEditor();

        await untilHolds(root.service, () =>
          own.length > 0 || shared.length > 0 ? true : undefined,
        );

        expect(shared).toEqual([]);
        expect(own).toEqual(["open_in_editor"]);
      } finally {
        bridge.invoke = sharedAnswer;
      }
    },
    scaledTimeout(SCAN_CEILING_MS) * 2,
  );
});
