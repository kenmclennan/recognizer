import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const TEXT = "x = 1\n";
const MEMBERS = [
  { name: "K", kind: "constant", exported: true, value: "30000", line: 2 },
  {
    name: "C",
    kind: "class",
    exported: true,
    line: 3,
    bases: ["Exception", "Base"],
    fields: [
      { name: "a", type: "int", line: 4, private: false },
      { name: "_b", line: 7, private: true },
    ],
    methods: [
      {
        name: "go",
        line: 5,
        params: [{ name: "x", type: "int" }, { name: "y" }],
        returns: "string",
        private: false,
      },
      { name: "_h", line: 9, params: [], private: true },
    ],
  },
  {
    name: "f",
    kind: "function",
    exported: true,
    line: 11,
    params: [],
    returns: "void",
  },
  { name: "Alias", kind: "type", exported: true, line: 13 },
  { name: "_g", kind: "function", exported: false, line: 14, params: [] },
  {
    name: "I",
    kind: "interface",
    exported: true,
    line: 16,
    bases: [],
    fields: [],
    methods: [],
  },
];
const MODULES = ["p/m.py", "p/o.py"];
const SCAN = {
  files: MODULES.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: [
    { id: "p/m.py", kind: "module", members: MEMBERS },
    {
      id: "p/o.py",
      kind: "module",
      members: [
        { name: "only", kind: "function", exported: true, line: 1, params: [] },
      ],
    },
  ],
  edges: [],
  foreign: [],
};

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
${FAKE_WORKER}

const recording = ${JSON.stringify(recording)};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const q = (selector) => document.querySelector(selector);
const qa = (selector) => [...document.querySelectorAll(selector)];
const cs = (node) => getComputedStyle(node);

const KEY = "recognizer.show-private";
let drawn = null;

async function open(seed) {
  drawn?.dispose();
  host.replaceChildren();
  localStorage.clear();
  if (seed !== null) {
    localStorage.setItem(KEY, seed);
  }
  drawn = await drawRecording(host, recording);
  await until(() => q('.tree .row[data-path="p"]'));
}

async function until(find) {
  for (let waited = 0; waited < 400 && !find(); waited += 1) {
    await tick();
  }
  await tick();
}

async function select(id) {
  if (!q('.tree .row[data-path="' + id + '"]')) {
    click(q('.tree .row[data-path="p"] .name'));
    await until(() => q('.tree .row[data-path="' + id + '"] .reye'));
  }
  const check = q('.tree .row[data-path="' + id + '"] .reye');
  if (check.getAttribute("aria-pressed") !== "true") {
    click(check);
    await until(() => q('.box[data-id="' + id + '"] .box-body'));
  }
  click(q('.box[data-id="' + id + '"] .box-body'));
  await tick();
  if (!q(".inspector-panel .pswitch")) {
    click(q('.selection-bar [aria-label^="Contents"]'));
    await until(() => q(".inspector-panel .pswitch"));
  }
}

function snap() {
  const cards = qa(".inspector-panel .card");
  const tk = (cls, scope) => {
    const node = (scope || q(".inspector-panel")).querySelector("." + cls);
    return node ? { color: cs(node).color, weight: cs(node).fontWeight } : null;
  };
  const cardOf = (hover) => cards.find((card) => card.querySelector(".card-code").textContent.includes(hover));
  const classCard = cardOf("class C");
  const fnCard = cardOf("f()");
  const constCard = cardOf("K");
  const privFn = cardOf("_g");
  const style = (node) => {
    const s = cs(node);
    const label = cs(node.querySelector(".card-kind"));
    return {
      bg: s.backgroundColor,
      borderColor: s.borderTopColor,
      borderWidth: s.borderTopWidth,
      edgeWidth: s.borderLeftWidth,
      edgeColor: s.borderLeftColor,
      opacity: s.opacity,
      labelColor: label.color,
      labelSize: label.fontSize,
      labelCase: label.textTransform,
      labelWeight: label.fontWeight,
      lineColor: cs(node.querySelector(".card-line")).color,
      padding: s.padding,
      codeLineHeight: cs(node.querySelector(".card-code")).lineHeight,
      codeFontSize: cs(node.querySelector(".card-code")).fontSize,
    };
  };
  return {
    switchOn: q(".inspector-panel .pswitch")?.getAttribute("aria-checked"),
    switchBeforeCards: q(".inspector-panel .pswitch")?.compareDocumentPosition(q(".inspector-panel .card")) === Node.DOCUMENT_POSITION_FOLLOWING,
    labels: cards.map((card) => card.querySelector(".card-kind").textContent),
    lines: cards.map((card) => card.querySelector(".card-label .card-line")?.textContent ?? null),
    edges: cards.map((card) => cs(card).borderLeftColor),
    kinds: cards.map((card) => cs(card.querySelector(".card-kind")).color),
    memberLines: classCard ? [...classCard.querySelectorAll(".card-member .card-line")].map((n) => n.textContent) : [],
    hidden: classCard?.querySelector(".card-hidden")?.textContent ?? null,
    tokens: {
      keyword: tk("tk-keyword", classCard),
      name: tk("tk-name", classCard),
      type: tk("tk-type", classCard),
      param: tk("tk-param", classCard),
      plain: tk("tk-plain", classCard),
      value: tk("tk-value", constCard),
      builtIn: tk("tk-keyword", fnCard),
    },
    builtInText: fnCard?.querySelector(".tk-keyword")?.textContent ?? null,
    classStyle: classCard ? style(classCard) : null,
    privCard: privFn ? { opacity: cs(privFn).opacity, mark: !!privFn.querySelector(".pmark") } : null,
    privLines: classCard ? [...classCard.querySelectorAll(".card-member.priv")].map((n) => ({ opacity: cs(n).opacity, mark: n.querySelector(".pmark")?.textContent ?? null })) : [],
    cardCount: cards.length,
  };
}

(async () => {
  const facts = {};
  await open(null);

  await select("p/m.py");
  facts.off = snap();

  click(q(".inspector-panel .pswitch"));
  await tick();
  facts.on = snap();
  facts.stored = localStorage.getItem(KEY);

  await select("p/o.py");
  facts.otherModule = snap().switchOn;
  await select("p/m.py");
  facts.backAgain = snap().switchOn;

  const carry = localStorage.getItem(KEY);
  await open(carry);
  await select("p/m.py");
  facts.newWindow = snap().switchOn;

  await open(null);
  await select("p/m.py");
  facts.emptyStorage = snap().switchOn;

  await open("1");
  await select("p/m.py");
  facts.badStorage = snap().switchOn;

  localStorage.setItem(KEY, "true");
  facts.realStorage = localStorage.getItem(KEY);

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa(unescape(encodeURIComponent("ERR " + e.message + " " + e.stack))); });
`;

const PINNED = {
  class: "#bc8cff",
  function: "#58a6ff",
  type: "#3fb950",
  interface: "#f778ba",
  constant: "#d29922",
  keyword: "#ff7b72",
  name: "#d2a8ff",
  typeToken: "#79c0ff",
  param: "#ffa657",
  value: "#a5d6ff",
  punct: "#8b949e",
  bg: "#262c33",
  border: "#3d444d",
};

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);

  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};

type Token = { color: string; weight: string } | null;
type Snap = {
  switchOn: string;
  switchBeforeCards: boolean;
  labels: string[];
  lines: (string | null)[];
  edges: string[];
  kinds: string[];
  memberLines: string[];
  hidden: string | null;
  tokens: Record<string, Token>;
  builtInText: string | null;
  classStyle: Record<string, string>;
  privCard: { opacity: string; mark: boolean } | null;
  privLines: { opacity: string; mark: string | null }[];
  cardCount: number;
};
type Facts = {
  off: Snap;
  on: Snap;
  stored: string;
  otherModule: string;
  backAgain: string;
  newWindow: string;
  emptyStorage: string;
  badStorage: string;
  realStorage: string;
};

describe.skipIf(webkit === undefined)("the Contents cards", () => {
  let facts = {} as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot({
      config:
        "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
      files: Object.fromEntries(MODULES.map((id) => [id, TEXT])),
      programs: {
        "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
      },
    });

    facts = await collectFacts<Facts>(HARNESS(recording), "cards");
  }, scaledTimeout(240000));

  const pin = PINNED;

  it(`lists cards in file order with labels, lines and edge colours`, () => {
    const { off } = facts;

    expect(off.labels).toEqual([
      "Constant",
      "Class",
      "Function",
      "Type",
      "Interface",
    ]);
    expect(off.lines).toEqual(["2", "3", null, "13", "16"]);
    expect(off.edges).toEqual(
      [pin.constant, pin.class, pin.function, pin.type, pin.interface].map(rgb),
    );
    expect(off.kinds).toEqual(off.edges);
    expect(off.switchBeforeCards).toBe(true);
  });

  it(`colours each token role and bolds the name`, () => {
    const { tokens } = facts.off;

    expect(tokens.keyword?.color).toBe(rgb(pin.keyword));
    expect(tokens.name?.color).toBe(rgb(pin.name));
    expect(tokens.name?.weight).toBe("700");
    expect(tokens.type?.color).toBe(rgb(pin.typeToken));
    expect(tokens.param?.color).toBe(rgb(pin.param));
    expect(tokens.value?.color).toBe(rgb(pin.value));
    expect(tokens.plain?.color).toBe(rgb(pin.punct));
    expect(facts.off.builtInText).toBe("void");
    expect(tokens.builtIn?.color).toBe(rgb(pin.keyword));
  });

  it(`styles the card surface and label`, () => {
    const style = facts.off.classStyle;

    expect(style.bg).toBe(rgb(pin.bg));
    expect(style.borderColor).toBe(rgb(pin.border));
    expect(style.borderWidth).toBe("1px");
    expect(style.edgeWidth).toBe("3px");
    expect(style.labelSize).toBe("10px");
    expect(style.labelCase).toBe("uppercase");
    expect(style.labelWeight).toBe("600");
  });

  it("the Contents tab's code card has line-height 1.7", () => {
    const style = facts.off.classStyle;

    expect(style.codeFontSize).toBe("11.5px");
    expect(Number.parseFloat(style.codeLineHeight)).toBeCloseTo(19.55, 3);
    expect(style.padding).toBe("6px 8px");
    expect(style.labelWeight).toBe("600");
    expect(style.borderWidth).toBe("1px");
  });

  it("interleaves a class's fields and methods by line", () => {
    expect(facts.on.memberLines).toEqual(["4", "5", "7", "9"]);
  });

  it("hides private members and counts them while the switch is off", () => {
    const { off } = facts;

    expect(off.switchOn).toBe("false");
    expect(off.memberLines).toEqual(["4", "5"]);
    expect(off.hidden).toBe("1 private field, 1 private method hidden");
    expect(off.labels).not.toContain("Function private");
    expect(off.cardCount).toBe(5);
  });

  it("shows private members dimmed and marked when the switch is on", () => {
    const { on } = facts;

    expect(on.switchOn).toBe("true");
    expect(on.hidden).toBeNull();
    expect(on.cardCount).toBe(6);
    expect(Number(on.privCard?.opacity)).toBe(0.55);
    expect(on.privCard?.mark).toBe(true);
    expect(on.privLines).toEqual([
      { opacity: "0.55", mark: "private" },
      { opacity: "0.55", mark: "private" },
    ]);
  });

  it("remembers the switch across modules, windows and launches", () => {
    const f = facts;

    expect(f.stored).toBe("true");
    expect(f.otherModule).toBe("true");
    expect(f.backAgain).toBe("true");
    expect(f.newWindow).toBe("true");
    expect(f.emptyStorage).toBe("false");
    expect(f.badStorage).toBe("false");
    expect(f.realStorage).toBe("true");
  });
});
