import { beforeAll, describe, expect, it, vi } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import {
  apply,
  FEATURE,
  lines,
  onBranch,
  pageHarness,
  recorded,
  stage,
} from "../commits-panel-recordings";

vi.mock("../../../cli/src/serve/history-channel", async () => {
  const module = await import("../../../cli/test/support/in-process-history");

  return module.historyChannelModule;
});

const BODY = `
  await draw("main");
  await openPanel();
  click(tabNamed("Branches"));
  await tick();
  const cardText = () => { const c = q(".commits-card"); return c.hidden ? null : [...c.children].map((n) => n.className + ":" + n.textContent); };
  const impactNode = rowFor("feature/x").querySelector(".commits-impact");
  hover(impactNode, "pointerenter", 1390, 790);
  const countCard = q(".commits-card");
  const box = countCard.getBoundingClientRect();
  facts.countCard = { lines: cardText(), insideWindow: box.right <= window.innerWidth && box.bottom <= window.innerHeight && box.left >= 0 && box.top >= 0 };
  hover(impactNode, "pointerleave");
  facts.countCardGone = cardText();
  hover(rowFor("feature/x").querySelector(".commits-row-title"), "pointerenter");
  facts.titleCard = cardText();
  hover(q(".commits-row .commits-row-title"), "pointerleave");

  await draw("main");
  await openPanel();
  click(tabNamed("Branches"));
  await tick();
  const card = () => q(".commits-card");
  const hvText = () => cardText();
  const count = () => rowFor("feature/x").querySelector(".commits-impact");
  const title = () => rowFor("feature/x").querySelector(".commits-row-title");
  const refresh = async () => { emit("git-changed"); await tick(); };
  const replaceSpy = { calls: 0 };
  const realReplace = card().replaceChildren.bind(card());
  card().replaceChildren = (...nodes) => { replaceSpy.calls += 1; return realReplace(...nodes); };

  hover(count(), "pointerenter");
  const cardBefore = card();
  const countBefore = count();
  const textBefore = hvText();
  const spyBefore = replaceSpy.calls;
  await refresh();
  await refresh();
  facts.popoverKept = { visibleFirst: textBefore !== null, sameCard: q(".commits-card") === cardBefore, sameCount: count() === countBefore, hidden: card().hidden, textSame: JSON.stringify(hvText()) === JSON.stringify(textBefore), redraws: replaceSpy.calls - spyBefore };

  const styleBefore = card().style.left + "|" + card().style.top;
  const spyChanged = replaceSpy.calls;
  drawn.release("changed");
  await refresh();
  facts.popoverUpdated = { hidden: card().hidden, sameCard: q(".commits-card") === cardBefore, sameCount: count() === countBefore, lines: hvText(), style: card().style.left + "|" + card().style.top === styleBefore, redraws: replaceSpy.calls - spyChanged };

  drawn.release("spikeGone");
  await refresh();
  facts.popoverMixed = { hidden: card().hidden, sameCount: count() === countBefore, rows: titlesOf(".commits-row") };

  hover(count(), "pointerleave");
  facts.leftTrigger = card().hidden;

  hover(title(), "pointerenter");
  const titleCardBefore = card();
  const titleTextBefore = hvText();
  await refresh();
  facts.titleKept = { visibleFirst: titleTextBefore !== null && titleTextBefore[0].endsWith("feature/x"), sameCard: q(".commits-card") === titleCardBefore, hidden: card().hidden, textSame: JSON.stringify(hvText()) === JSON.stringify(titleTextBefore) };
  hover(title(), "pointerleave");

  hover(count(), "pointerenter");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  facts.escape = card().hidden;
  hover(count(), "pointerenter");
  hover(count(), "pointerdown");
  const insideKept = !card().hidden;
  hover(document.body, "pointerdown");
  facts.pointerdown = { insideKept, outsideHidden: card().hidden };

  hover(count(), "pointerenter");
  drawn.release("featureGone");
  await refresh();
  facts.rowGone = card().hidden;

  drawn.release("back");
  await refresh();
  const clickRow = rowFor("feature/x");
  const beforeClicks = ranges().length;
  drawn.release("rebased");
  await refresh();
  click(rowFor("feature/x"));
  await tick();
  facts.clickPick = { sameRow: rowFor("feature/x") === clickRow, call: ranges().slice(beforeClicks) };
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "the Commits panel in a real browser",
  () => {
    let f = {} as Facts;
    let middle = "";

    beforeAll(async () => {
      const main = await recorded({
        stages: (world) => [
          stage("base"),
          stage("changed", (root) => {
            root.repositories.checkout(root.repository, "feature/x");
            apply(root, {
              subject: "More",
              at: 1700000260,
              changes: [{ path: "p/c.py", text: lines(8, "fc") }],
            });
            root.repositories.checkout(root.repository, "main");
          }),
          stage("spikeGone", (root) =>
            root.repositories.deleteBranch(root.repository, "spike"),
          ),
          stage("featureGone", (root) =>
            root.repositories.deleteBranch(root.repository, "feature/x"),
          ),
          stage("back", (root) => {
            onBranch(root, "feature/x", world.shas.Older as string, FEATURE);
          }),
          stage("rebased", (root) => {
            onBranch(root, "feature/x", world.shas.Middle as string, {
              subject: "Gift cards again",
              at: 1700000270,
              changes: [{ path: "p/a.py", text: lines(12, "a") }],
            });
          }),
        ],
      });

      middle = (main.shas as Record<string, string>).Middle as string;
      f = await collectFacts<Facts>(
        pageHarness({ main }, BODY),
        "commits-panel-cards",
      );
    }, scaledTimeout(240_000));

    it("shows the count card with a file under each status and the title card, clamped inside the window, and hides them on leave", () => {
      expect(f.countCard.lines).toEqual([
        "commits-card-heading:3 files on the canvas",
        "commits-card-group added:1 added",
        "commits-card-file added:p/b.py",
        "commits-card-group modified:1 modified",
        "commits-card-file modified:p/a.py",
        "commits-card-group removed:1 removed",
        "commits-card-file removed:p/d.py",
        "commits-card-group:1 file not on the canvas",
        "commits-card-file:docs/x.md",
      ]);
      expect(f.countCard.insideWindow).toBe(true);
      expect(f.countCardGone).toBeNull();
      expect(f.titleCard?.[0]).toBe("commits-card-heading:feature/x");
    });

    it("keeps the card open and the same element when a refresh leaves the hovered row unchanged", () => {
      expect(f.popoverKept.visibleFirst).toBe(true);
      expect(f.popoverKept.hidden).toBe(false);
      expect(f.popoverKept.sameCard).toBe(true);
      expect(f.popoverKept.sameCount).toBe(true);
      expect(f.popoverKept.textSame).toBe(true);
    });

    it("updates the open card in place when the hovered branch's files change", () => {
      expect(f.popoverUpdated.hidden).toBe(false);
      expect(f.popoverUpdated.sameCard).toBe(true);
      expect(f.popoverUpdated.sameCount).toBe(true);
      expect(f.popoverUpdated.lines).toContain(
        "commits-card-file added:p/c.py",
      );
      expect(f.popoverUpdated.style).toBe(true);
    });

    it("redraws the card only when its lines changed", () => {
      expect(f.popoverKept.redraws).toBe(0);
      expect(f.popoverUpdated.redraws).toBe(1);
    });

    it("keeps the card for the hovered branch when another branch leaves the list", () => {
      expect(f.popoverMixed.rows).toEqual(["main", "feature/x"]);
      expect(f.popoverMixed.hidden).toBe(false);
      expect(f.popoverMixed.sameCount).toBe(true);
    });

    it("hides the card when the hovered row leaves the list", () => {
      expect(f.rowGone).toBe(true);
    });

    it("hides the card when the pointer leaves its trigger", () => {
      expect(f.leftTrigger).toBe(true);
    });

    it("hides the card on Escape and on a pointerdown outside the trigger, and keeps it on a pointerdown inside", () => {
      expect(f.escape).toBe(true);
      expect(f.pointerdown).toEqual({ insideKept: true, outsideHidden: true });
    });

    it("keeps the title card across a refresh", () => {
      expect(f.titleKept.visibleFirst).toBe(true);
      expect(f.titleKept.hidden).toBe(false);
      expect(f.titleKept.sameCard).toBe(true);
      expect(f.titleKept.textSame).toBe(true);
    });

    it("keeps a reused row's click bound to its current pick", () => {
      expect(f.clickPick.sameRow).toBe(true);
      expect(f.clickPick.call).toEqual([`${middle}..feature/x`]);
    });
  },
);
