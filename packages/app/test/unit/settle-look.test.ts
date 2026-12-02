import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";

function harness(recording: unknown): string {
  return `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording, settle } from ${JSON.stringify(here("../test/look-draw.ts"))};
${FAKE_WORKER}

const recording = ${JSON.stringify(recording)};
const thrown = async (run) => {
  try {
    await run();
    return "";
  } catch (e) {
    return e.message;
  }
};

(async () => {
  const container = document.getElementById("content");
  const beforeDraw = await thrown(() => settle(null));
  const drawn = await drawRecording(container, recording);

  await settle();

  const settled = { pending: drawn.pending(), quiet: drawn.quiet() };
  const tooFewTurns = await thrown(() => settle(drawn, 2));

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify({ beforeDraw, settled, tooFewTurns }))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;
}

type Facts = {
  beforeDraw: string;
  settled: { pending: number; quiet: boolean };
  tooFewTurns: string;
};

describe.skipIf(webkit === undefined)("settling a drawn recording", () => {
  let facts = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot({
      config: "sensors:\n  crap: {}\n  mutation: {}\n",
      warm: async (root) => {
        for (;;) {
          const rows = await root.view.rows();

          if (rows.length === 3) {
            break;
          }

          await root.service.signal(50);
        }
      },
    });

    facts = await collectFacts<Facts>(harness(recording), "settle");
  }, scaledTimeout(180000));

  it("returns with no invoke pending and the recording quiet", () => {
    expect(facts.settled).toEqual({ pending: 0, quiet: true });
  });

  it("throws when fewer turns are allowed than three calm ones need", () => {
    expect(facts.tooFewTurns).toBe("the page never settled");
  });

  it("throws when nothing has been drawn", () => {
    expect(facts.beforeDraw).toBe("there is no drawn recording to settle");
  });
});
