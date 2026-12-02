import type { FindingGroupModel, GroupHelp } from "@recognizer/core";
import { button, el } from "./dom";
import type { CardModel, CardRowModel } from "./finding-card";
import { shortName } from "./finding-sentence";
import type { FindingRow } from "./findings-order";
import { icon } from "./icons";

export type FindingRowActions = {
  toggle: (id: string) => void;
  addToView: (module: string) => void;
};

export type FindingsPanelActions = FindingRowActions & {
  toggleGroup: (key: string) => void;
  openSensors: () => void;
  setOnlyThisView: (on: boolean) => void;
};

export type FindingsPanelModel = {
  scope: { caption: string; on: boolean } | null;
  header: string | null;
  freshness: {
    text: string;
    action: { label: string; run: () => void } | null;
  } | null;
  noPolicy: boolean;
  groups: {
    group: FindingGroupModel<FindingRow>;
    open: boolean;
    cards: CardModel[];
    none: boolean;
  }[];
  active: string | null;
  absent: (module: string) => boolean;
  empty: string | null;
};

export type FindingsPanelView = {
  element: HTMLElement;
  render: (model: FindingsPanelModel) => void;
};

function itemNode(
  row: CardRowModel,
  severity: "violation" | "warning",
  absent: boolean,
  actions: FindingRowActions,
): HTMLElement {
  const node = el("div", "finding-item");
  const text = el("span", "finding-item-text");

  node.append(el("span", `finding-mark ${severity}`), text);

  if (row.kind === "edge") {
    const names = `${shortName(row.from)} -> ${shortName(row.to)}`;

    text.textContent =
      row.lines === undefined || row.lines.length === 0
        ? names
        : `${names}, line ${row.lines.join(", ")}`;

    return node;
  }

  text.append(el("span", "finding-item-name", row.name));

  if (row.folder !== "") {
    text.append(el("span", "finding-folder", row.folder));
  }

  if (row.kind === "test") {
    text.append(
      el(
        "span",
        "finding-folder",
        row.names.length === 0 ? "(names unknown)" : row.names.join(", "),
      ),
    );
  }

  if (absent && row.kind !== "test") {
    node.append(
      button("Add to view", "finding-add", () => actions.addToView(row.module)),
    );
  }

  return node;
}

export function buildFindingCard(
  card: CardModel,
  severity: "violation" | "warning",
  state: { open: boolean; absent: (module: string) => boolean },
  actions: FindingRowActions,
): HTMLElement {
  const node = el("div", state.open ? "finding-card open" : "finding-card");
  const head = button("", "finding-card-head", () => actions.toggle(card.id));

  node.dataset.id = card.id;
  head.setAttribute("aria-expanded", String(state.open));
  head.append(el("span", "finding-name", card.name));

  if (card.folder !== "") {
    head.append(el("span", "finding-folder", card.folder));
  }

  head.append(el("span", "finding-sentence", card.sentence));
  node.append(head);

  if (state.open) {
    const more = el("div", "finding-more");

    for (const row of card.rows) {
      more.append(
        itemNode(
          row,
          severity,
          row.kind !== "edge" &&
            row.kind !== "test" &&
            state.absent(row.module),
          actions,
        ),
      );
    }

    node.append(more);
  }

  return node;
}

const NO_POLICY_LINE = "No policy: dependency direction isn't checked";

const NO_POLICY_HELP: GroupHelp = {
  means:
    "Dependency direction is only checked against a policy, and this repository has none.",
  todo: "Add .recognizer/policy.yaml naming the layers, inner first. Examples ship in docs/policies/hexagonal.yaml and docs/policies/vertical-slices.yaml.",
};

const escapeGuarded = new WeakSet<Document>();
const dismissedWhileHovered = new WeakMap<Document, Set<string>>();

function dismissedKeys(doc: Document): Set<string> {
  let keys = dismissedWhileHovered.get(doc);

  if (keys === undefined) {
    keys = new Set();
    dismissedWhileHovered.set(doc, keys);
  }

  return keys;
}

function dismissHoveredTips(doc: Document): void {
  if (escapeGuarded.has(doc)) {
    return;
  }

  escapeGuarded.add(doc);
  doc.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") {
        return;
      }

      const hovered = doc.querySelectorAll<HTMLElement>(
        ".finding-info[data-hovered]:not([data-dismissed])",
      );

      if (hovered.length === 0) {
        return;
      }

      for (const info of hovered) {
        info.dataset.dismissed = "true";

        if (info.dataset.tipKey !== undefined) {
          dismissedKeys(doc).add(info.dataset.tipKey);
        }
      }

      event.stopPropagation();
    },
    true,
  );
}

function infoControl(
  group: { key: string; name: string },
  help: GroupHelp,
): [HTMLButtonElement, HTMLElement] {
  const tipId = `finding-tip-${group.key.replace(/[^a-z0-9]+/gi, "-")}`;
  const info = el("button", "finding-info");
  const tip = el("div", "finding-tip");
  const means = el("p", "finding-tip-line");
  const todo = el("p", "finding-tip-line");

  const doc = info.ownerDocument;

  info.type = "button";
  info.dataset.tipKey = tipId;
  info.setAttribute("aria-label", `About ${group.name}`);
  info.setAttribute("data-label", `About ${group.name}`);
  info.setAttribute("aria-describedby", tipId);
  info.append(icon("info"));
  info.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      info.dataset.dismissed = "true";
    }
  });
  info.addEventListener("blur", () => {
    delete info.dataset.dismissed;
  });
  info.addEventListener("pointerenter", () => {
    info.dataset.hovered = "true";
  });
  info.addEventListener("pointerleave", () => {
    delete info.dataset.hovered;
    delete info.dataset.dismissed;
    dismissedKeys(doc).delete(tipId);
  });
  dismissHoveredTips(doc);

  if (dismissedKeys(doc).has(tipId)) {
    info.dataset.hovered = "true";
    info.dataset.dismissed = "true";

    const release = (event: PointerEvent): void => {
      if (!info.isConnected) {
        return;
      }

      if (event.target instanceof Node && info.contains(event.target)) {
        return;
      }

      doc.removeEventListener("pointermove", release);
      delete info.dataset.hovered;
      delete info.dataset.dismissed;
      dismissedKeys(doc).delete(tipId);
    };

    doc.addEventListener("pointermove", release);
  }

  tip.id = tipId;
  tip.setAttribute("role", "tooltip");
  means.append(el("span", "finding-tip-label", "What it means"));
  means.append(el("span", "finding-tip-text", help.means));
  todo.append(el("span", "finding-tip-label", "What to do"));
  todo.append(el("span", "finding-tip-text", help.todo));
  tip.append(means, todo);

  return [info, tip];
}

export function buildFindingGroup(
  group: FindingGroupModel<FindingRow>,
  open: boolean,
  cards: CardModel[],
  state: {
    active: string | null;
    absent: (module: string) => boolean;
    none?: boolean;
  },
  actions: FindingRowActions & { toggleGroup: (key: string) => void },
): HTMLElement {
  const block = el("div", open ? "finding-group open" : "finding-group");
  const line = el("div", "finding-group-line");
  const head = el("button", "finding-group-head");

  block.dataset.group = group.key;
  head.type = "button";
  head.setAttribute("aria-expanded", String(open));
  head.append(
    el("span", "finding-chevron", "›"),
    el("span", `finding-mark ${group.severity}`),
    el("span", "finding-group-name", group.name),
  );
  line.append(head);

  if (group.help !== null) {
    line.append(...infoControl(group, group.help));
  }

  line.append(
    el(
      "span",
      state.none === true
        ? "finding-group-count none-yet"
        : "finding-group-count",
      state.none === true ? "none yet" : String(group.rows.length),
    ),
  );
  line.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".finding-info, .finding-tip")
    ) {
      return;
    }

    actions.toggleGroup(group.key);
  });
  block.append(line);

  if (open) {
    group.rows.forEach((row, index) => {
      block.append(
        buildFindingCard(
          cards[index] as CardModel,
          row.severity,
          { open: row.id === state.active, absent: state.absent },
          actions,
        ),
      );
    });
  }

  return block;
}

export function buildFindingsPanelView(
  actions: FindingsPanelActions,
): FindingsPanelView {
  const element = el("div", "findings-panel");
  const header = el("div", "findings-header", "Findings");
  const scope = el("div", "findings-scope seg");
  const canvas = button("", "findings-scope-canvas", () =>
    actions.setOnlyThisView(true),
  );
  const all = button("Whole repository", "findings-scope-all", () =>
    actions.setOnlyThisView(false),
  );
  const line = el("p", "findings-line");
  const fresh = el("div", "findings-fresh");
  const policy = el("div", "findings-policy");
  const list = el("div", "finding-groups");
  const empty = el("p", "findings-empty");

  scope.append(canvas, all);
  element.append(header, scope, fresh, policy, line, list, empty);

  return {
    element,
    render(model) {
      const scopeOn = model.scope?.on ?? false;

      scope.hidden = model.scope === null;
      canvas.textContent = model.scope?.caption ?? "";
      canvas.setAttribute("aria-pressed", String(scopeOn));
      all.setAttribute("aria-pressed", String(!scopeOn));
      canvas.classList.toggle("on", scopeOn);
      all.classList.toggle("on", !scopeOn);
      line.textContent = model.header ?? "";
      line.hidden = model.header === null;
      fresh.hidden = model.freshness === null;
      fresh.replaceChildren();

      if (model.freshness !== null) {
        const action = model.freshness.action;

        fresh.append(
          icon("circle-alert", "findings-fresh-icon"),
          el("span", "findings-fresh-text", model.freshness.text),
        );

        if (action !== null) {
          fresh.append(
            button(action.label, "findings-fresh-link", () => action.run()),
          );
        }
      }

      policy.hidden = !model.noPolicy;
      policy.replaceChildren();

      if (model.noPolicy) {
        policy.append(
          el("span", "findings-policy-text", NO_POLICY_LINE),
          ...infoControl(
            { key: "no-policy", name: "the missing policy" },
            NO_POLICY_HELP,
          ),
        );
      }

      empty.textContent = model.empty ?? "";
      empty.hidden = model.empty === null;
      list.replaceChildren(
        ...model.groups.map(({ group, open, cards, none }) =>
          buildFindingGroup(
            group,
            open,
            cards,
            { active: model.active, absent: model.absent, none },
            actions,
          ),
        ),
      );
    },
  };
}
