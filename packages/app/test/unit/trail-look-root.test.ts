import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { type Snap, trailHarness, trailScenario } from "./trail-harness";

const STEPS = `
(async () => {
  await mount(1800, { tree: 280, inspector: 340 });
  const reselect = async () => {
    click(q('.box[data-id="app/hub.py"] .box-body'));
    await tick();
    const deps = q('.selection-bar [aria-label^="Dependencies"]');
    if (!deps.classList.contains("on")) click(deps);
    await tick();
  };

  const arrow = arrowOf(rowIn(0, "lib/a.py", "uses"));
  facts.arrow = {
    visibility: getComputedStyle(arrow).visibility,
    label: arrow.getAttribute("aria-label"),
    hoverRule: [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).some((rule) => rule.selectorText && /:hover/.test(rule.selectorText) && /\\.follow/.test(rule.selectorText) && rule.style.visibility === "visible"),
    inRow: q('.row[data-id="lib/a.py"]').querySelectorAll("button:not(.reye)").length,
  };
  facts.single = snap();
  click(rowIn(0, "lib/a.py", "uses").querySelector(".reye"));
  await tick();

  await reselect();
  await follow(0, "lib/a.py");
  facts.followA = snap();
  await follow(1, "lib/c.py");
  facts.followC = snap();
  facts.lastCrumb = (() => {
    const last = qa(".inspector-crumbs .crumb").at(-1);
    const before = snap().active;
    click(last);
    return { weight: getComputedStyle(last).fontWeight, disabled: last.disabled, unchanged: JSON.stringify(before) === JSON.stringify(snap().active) };
  })();
  facts.earlierCrumb = (() => {
    const first = qa(".inspector-crumbs .crumb")[0];
    return { weight: getComputedStyle(first).fontWeight, disabled: first.disabled };
  })();
  await follow(2, "lib/d.py");
  facts.four = snap();
  const stripEl = q(".inspector-strip");
  facts.stripLook = {
    writing: getComputedStyle(stripEl.querySelector(".strip-name")).writingMode,
    width: Math.round(stripEl.getBoundingClientRect().width),
  };

  click(qa(".inspector-strip")[0]);
  await tick();
  facts.broughtBack = snap();
  click(qa(".inspector-crumbs .crumb")[3]);
  await tick();
  facts.viaCrumb = snap();

  facts.routeEnabled = snap().route;
  click(q(".crumb-route"));
  await tick();
  facts.afterRoute = snap();
  facts.outline = {
    trail: getComputedStyle(q('.box[data-id="lib/c.py"] .box-body')).strokeDasharray,
    plain: getComputedStyle(q('.box[data-id="lib/b.py"] .box-body') || q('.box[data-id="lib/c.py"] .box-body')).strokeDasharray,
  };

  click(qa(".inspector-strip")[0]);
  await tick();
  await follow(0, "lib/b.py");
  facts.replaced = snap();

  const resizer = q(".panel-resizer-inspector");
  resizer.setPointerCapture = () => {};
  resizer.releasePointerCapture = () => {};
  const fire = (type, x) => resizer.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, bubbles: true }));
  fire("pointerdown", 1000);
  fire("pointermove", 960);
  fire("pointerup", 960);
  await tick();
  facts.dragged = snap();

  click(panels()[1].querySelector('.ib[aria-label="Close this panel"]'));
  await tick();
  facts.closed = snap();

  await follow(0, "lib/a.py");
  click(q('.box[data-id="lib/a.py"] .box-body'));
  await tick();
  facts.canvasClick = snap();

  await mount(1800, { tree: 280, inspector: 340 });
  await follow(0, "lib/a.py");
  await followActive("lib/c.py");
  await followActive("lib/d.py");
  facts.longWide = snap();

  await mount(1800, { tree: 280, inspector: 340 });
  const host = q(".inspector-crumbs-host");
  host.style.width = "300px";
  host.style.overflow = "hidden";
  await follow(0, "lib/a.py");
  await followActive("lib/c.py");
  await followActive("lib/d.py");
  const more = q(".inspector-crumbs .crumb-more");
  facts.longNarrow = {
    ...snap(),
    more: more ? { title: more.title, text: more.textContent } : null,
  };
  if (more) {
    click(more);
    await tick();
    facts.moreClick = snap();
  }

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  arrow: {
    visibility: string;
    label: string;
    hoverRule: boolean;
    inRow: number;
  };
  single: Snap;
  followA: Snap;
  followC: Snap;
  four: Snap;
  stripLook: { writing: string; width: number };
  broughtBack: Snap;
  viaCrumb: Snap;
  lastCrumb: { weight: string; disabled: boolean; unchanged: boolean };
  earlierCrumb: { weight: string; disabled: boolean };
  longWide: Snap;
  longNarrow: Snap & { more: { title: string; text: string } | null };
  moreClick: Snap;
  routeEnabled: boolean;
  afterRoute: Snap;
  outline: { trail: string; plain: string };
  replaced: Snap;
  dragged: Snap;
  closed: Snap;
  canvasClick: Snap;
};

describe.skipIf(webkit === undefined)("the trail", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(
      trailScenario(),
    );

    f = await collectFacts<Facts>(
      trailHarness(recording, STEPS, FAKE_WORKER),
      "trail",
    );
  }, scaledTimeout(120000));

  it("shows the follow arrow only on hover", () => {
    expect(f.arrow.visibility).toBe("hidden");
    expect(f.arrow.hoverRule).toBe(true);
    expect(f.arrow.label).toBe("Follow a.py into its own panel");
    expect(f.arrow.inRow).toBe(0);
  });
  it("opens a single panel with no breadcrumbs for a plain selection", () => {
    expect(f.single.shown).toBe(1);
    expect(f.single.crumbs).toEqual([]);
    expect(f.single.route).toBeNull();
    expect(f.single.widths).toEqual([340]);
    expect(f.single.outlined).toEqual([]);
  });
  it("follows a row into a panel on the right and highlights the followed row", () => {
    expect(f.followA.shown).toBe(2);
    expect(f.followA.heads).toEqual(["hub.py", "a.py"]);
    expect(f.followA.followed).toEqual([["lib/a.py"], []]);
    expect(f.followA.active).toEqual([false, true]);
  });
  it("names each module and each step's relationship in the breadcrumbs", () => {
    expect(f.followC.crumbs).toEqual(["hub.py", "a.py", "c.py"]);
    expect(f.followC.seps).toEqual(["uses", "uses"]);
    expect(f.followC.routeTitle).toBe("Put the trail on the canvas (P)");
  });
  it("draws each crumb as a button with a health dot and a chevron after the relation", () => {
    expect(f.followA.crumbs).toEqual(["hub.py", "a.py"]);
    expect(f.followA.dots).toBe(2);
    expect(f.followA.seps).toEqual(["uses"]);
    expect(f.followA.chevron).toBe(14);
  });
  it("makes the current crumb bold and inert and an earlier crumb a live button", () => {
    expect(f.lastCrumb.disabled).toBe(true);
    expect(Number(f.lastCrumb.weight)).toBeGreaterThanOrEqual(600);
    expect(f.lastCrumb.unchanged).toBe(true);
    expect(f.earlierCrumb.disabled).toBe(false);
    expect(Number(f.earlierCrumb.weight)).toBeLessThan(600);
  });
  it("collapses the earliest crumbs into an ellipsis when the strip is too narrow, without overflowing", () => {
    expect(f.longWide.overflows).toBe(false);
    expect(f.longWide.crumbs).toEqual(["hub.py", "a.py", "c.py", "d.py"]);
    expect(f.longNarrow.overflows).toBe(false);
    expect(f.longNarrow.more?.text).toBe("\u2026");
    expect(f.longNarrow.more?.title).toContain("hub.py");
    expect(f.longNarrow.crumbs.slice(-2)).toEqual(["c.py", "d.py"]);
    expect(f.longNarrow.crumbs.length).toBeLessThan(5);
  });
  it("goes to the latest hidden panel from the ellipsis", () => {
    expect(f.moreClick.active.filter(Boolean).length).toBe(1);
    expect(f.moreClick.active.indexOf(true)).toBeLessThan(
      f.longNarrow.active.indexOf(true),
    );
  });
  it("shows at most three panels and folds the earlier ones into vertical strips", () => {
    expect(f.followC.shown).toBe(3);
    expect(f.followC.strips).toEqual([]);
    expect(f.four.shown).toBe(3);
    expect(f.four.strips).toEqual(["hub.py"]);
    expect(f.four.heads).toEqual(["a.py", "c.py", "d.py"]);
    expect(f.stripLook).toEqual({ writing: "vertical-rl", width: 28 });
  });
  it("brings a folded panel back from its strip, folding the later ones on the right", () => {
    expect(f.broughtBack.heads).toEqual(["hub.py", "a.py", "c.py"]);
    expect(f.broughtBack.strips).toEqual(["d.py"]);
    expect(f.broughtBack.active).toEqual([true, false, false]);
  });
  it("brings a panel back from its breadcrumb", () => {
    expect(f.viaCrumb.heads).toEqual(["a.py", "c.py", "d.py"]);
    expect(f.viaCrumb.active).toEqual([false, false, true]);
  });
  it("outlines the trail's modules on the canvas and never fades them", () => {
    expect(f.followA.outlined).toEqual(["app/hub.py", "lib/a.py"]);
    expect(f.afterRoute.outlined).toEqual([
      "app/hub.py",
      "lib/a.py",
      "lib/c.py",
      "lib/d.py",
    ]);
    expect(f.afterRoute.dimOutlined).toBe(0);
    expect(f.outline.trail).not.toBe("none");
  });
  it("puts the trail on the canvas and disables the route icon once it is all there", () => {
    expect(f.routeEnabled).toBe(false);
    expect(f.followA.onCanvas).toEqual(["app/hub.py", "lib/a.py"]);
    expect(f.afterRoute.onCanvas).toEqual([
      "app/hub.py",
      "lib/a.py",
      "lib/c.py",
      "lib/d.py",
    ]);
    expect(f.afterRoute.route).toBe(true);
  });
  it("replaces the rest of the trail when an earlier panel follows a different row", () => {
    expect(f.replaced.crumbs).toEqual(["hub.py", "b.py"]);
    expect(f.replaced.followed[0]).toEqual(["lib/b.py"]);
  });
  it("closes a panel and everything to its right", () => {
    expect(f.closed.shown).toBe(1);
    expect(f.closed.crumbs).toEqual([]);
  });
  it("starts a new trail when the canvas selects a box", () => {
    expect(f.canvasClick.shown).toBe(1);
    expect(f.canvasClick.heads).toEqual(["a.py"]);
    expect(f.canvasClick.crumbs).toEqual([]);
  });
  it("gives every panel one shared width that a drag changes for all of them", () => {
    expect(f.four.widths).toEqual([340, 340, 340]);
    expect(f.dragged.widths).toEqual([360, 360]);
    expect(f.dragged.total).toBe(720);
  });
});
