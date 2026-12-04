import { ConfigKey } from "../shared/config-key.value-object.js";
import type { EditSteps, Step } from "./edit-step.value-object.js";
import { EditedKey } from "./edited-key.value-object.js";
import { ExistingNode } from "./existing-node.value-object.js";
import { ForbidList } from "./forbid-list.specification.js";
import { ForbidRuleValue } from "./forbid-rule-value.value-object.js";
import { KeyEditRules } from "./key-edit-rules.specification.js";
import { KeyLookup } from "./key-lookup.value-object.js";
import { KeyValue } from "./key-value.value-object.js";
import type {
  KeyedDocument,
  KeyedList,
  KeyedNode,
  KeyedSection,
} from "./keyed-nodes.value-object.js";
import { ListedValue } from "./listed-value.value-object.js";
import type {
  PublishedKey,
  PublishedKeys,
  PublishedSection,
} from "./published-keys.value-object.js";
import { UnlistableName } from "./unlistable-name.specification.js";

export type DocumentEdit =
  | { status: "ok"; changed: boolean }
  | { status: "absent" }
  | { status: "refused"; reason: string };

export type KeyReadOutcome =
  | { status: "ok"; lines: string[] }
  | { status: "absent" }
  | { status: "refused"; reason: string };

export interface Listing {
  readonly lines: string[];
  readonly skipped: string[];
}

export type OpenDocument = (
  subject: string,
) => KeyedDocument | { refused: string };

type Holder = { section: KeyedSection; name: string } | null;

type Descent =
  | { container: KeyedSection | KeyedList; holder: Holder }
  | { absent: true }
  | { refused: string };

type Opened = { doc: KeyedDocument } | { refused: string };

export class KeyDocument {
  private readonly opened = new Map<"document", KeyedDocument>();

  constructor(
    private readonly published: PublishedKeys,
    private readonly open: OpenDocument,
  ) {}

  set(key: string, raw: string): DocumentEdit {
    const base = this.prepare(key);

    if (KeyDocument.isFailure(base)) {
      return base;
    }

    const { typed, entry, doc } = base;
    const published = this.published;

    const countRefusal = EditedKey.of(key).valueCountRefusal(
      "set",
      entry.multi === true,
    );

    if (countRefusal !== null) {
      return KeyDocument.refuse(countRefusal);
    }

    const value = KeyValue.of(raw).typedFor(entry);

    if ("reason" in value) {
      return KeyDocument.refuse(value.reason);
    }

    const edit = KeyEditRules.over(published).stepsFor(typed);
    const steps = edit.list();
    const descent = KeyDocument.descend(doc, edit, true, published.subject);

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent) || descent.container.kind !== "section") {
      return KeyDocument.refuse(EditedKey.of(key).unreachableRefusal("set"));
    }

    const map = descent.container;
    const name = KeyDocument.lastStep(steps).name;
    const existing = map.get(name);

    const occupant = ExistingNode.of(existing.kind);
    const occupied = occupant.occupantRefusal(
      key,
      occupant.switchesToMap(entry.type, edit),
    );

    if (occupied !== null) {
      return KeyDocument.refuse(occupied);
    }

    const conflict = KeyEditRules.over(published).registrationConflict(
      typed,
      entry,
      map.names(),
    );

    if (conflict !== null) {
      return KeyDocument.refuse(conflict);
    }

    if (existing.kind === "scalar" && existing.value === value.value) {
      return { status: "ok", changed: false };
    }

    map.setScalar(name, value.value);

    return { status: "ok", changed: true };
  }

  add(key: string, raw: string): DocumentEdit {
    const base = this.prepare(key);

    if (KeyDocument.isFailure(base)) {
      return base;
    }

    const { typed, entry, doc } = base;
    const published = this.published;

    const countRefusal = EditedKey.of(key).valueCountRefusal(
      "add",
      entry.multi === true,
    );

    if (countRefusal !== null) {
      return KeyDocument.refuse(countRefusal);
    }

    const value = KeyValue.of(raw).typedFor(entry);

    if ("reason" in value) {
      return KeyDocument.refuse(value.reason);
    }

    const edit = KeyEditRules.over(published).stepsFor(typed);
    const steps = edit.list();
    const descent = KeyDocument.descend(doc, edit, true, published.subject);

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent) || descent.container.kind !== "section") {
      return KeyDocument.refuse(EditedKey.of(key).unreachableRefusal("add"));
    }

    const map = descent.container;
    const name = KeyDocument.lastStep(steps).name;
    const existing = map.get(name);
    const conflict = KeyEditRules.over(published).registrationConflict(
      typed,
      entry,
      map.names(),
    );

    if (conflict !== null) {
      return KeyDocument.refuse(conflict);
    }

    if (existing.kind === "empty") {
      map.setList(name).addScalar(value.value);

      return { status: "ok", changed: true };
    }

    if (existing.kind !== "list") {
      return KeyDocument.refuse(
        ExistingNode.of(existing.kind).notAListRefusal(key),
      );
    }

    const present = existing
      .items()
      .some((item) => item.kind === "scalar" && item.value === value.value);

    if (present) {
      return { status: "ok", changed: false };
    }

    existing.unflow();
    existing.addScalar(value.value);

    return { status: "ok", changed: true };
  }

  unset(key: string, raw?: string): DocumentEdit {
    const published = this.published;
    const retired = EditedKey.of(key).retiredUnsetDecision(raw);

    if (retired.kind === "unset-retired") {
      return this.unsetRetired(retired.path);
    }

    if (retired.kind === "refused") {
      return KeyDocument.refuse(retired.reason);
    }

    const parsed = ConfigKey.parse(key, "key");

    if ("reason" in parsed) {
      return KeyDocument.refuse(parsed.reason);
    }

    const typed = parsed.key.segments();
    const entry = KeyEditRules.over(published).resolveKey(typed);

    if (!("found" in entry)) {
      return KeyDocument.refuse(
        entry.isSection
          ? EditedKey.of(key).sectionUnsetRefusal()
          : entry.reason,
      );
    }

    if (raw === undefined && entry.found.retired !== undefined) {
      return this.unsetRetired(typed);
    }

    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    const doc = opened.doc;
    const edit = KeyEditRules.over(published).stepsFor(typed);
    const steps = edit.list();
    const descent = KeyDocument.descend(doc, edit, false, published.subject);

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent) || descent.container.kind !== "section") {
      return { status: "absent" };
    }

    const map = descent.container;
    const name = KeyDocument.lastStep(steps).name;
    const existing = map.get(name);

    if (existing.kind === "empty" && !map.has(name)) {
      return { status: "absent" };
    }

    if (existing.kind === "section") {
      return KeyDocument.refuse(EditedKey.of(key).sectionUnsetRefusal());
    }

    if (raw === undefined) {
      map.remove(name);

      if (
        map.names().length === 0 &&
        descent.holder !== null &&
        edit.dropsEmptyHolder()
      ) {
        descent.holder.section.remove(descent.holder.name);
      }

      return { status: "ok", changed: true };
    }

    const countRefusal = EditedKey.of(key).valueCountRefusal(
      "unset",
      entry.found.multi === true,
    );

    if (countRefusal !== null) {
      return KeyDocument.refuse(countRefusal);
    }

    if (
      existing.kind === "list" &&
      ForbidRuleValue.of(raw).isRemovalFrom(
        published.subject,
        key,
        existing.kind,
      )
    ) {
      return this.unsetForbidRule(map, name, existing, raw);
    }

    const value = KeyValue.of(raw).typedFor(entry.found);

    if ("reason" in value) {
      return KeyDocument.refuse(value.reason);
    }

    if (existing.kind !== "list") {
      return { status: "absent" };
    }

    const at = existing
      .items()
      .findIndex(
        (item) => item.kind === "scalar" && item.value === value.value,
      );

    if (at === -1) {
      return { status: "absent" };
    }

    existing.removeAt(at);

    if (existing.items().length === 0) {
      map.remove(name);
    }

    return { status: "ok", changed: true };
  }

  removeSection(section: string): DocumentEdit {
    const published = this.published;
    const base = this.sectionOf(section);

    if (KeyDocument.isFailure(base)) {
      return base;
    }

    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    const doc = opened.doc;
    const edit = KeyEditRules.over(published).stepsFor(base.typed);
    const steps = edit.list();
    const descent = KeyDocument.descend(doc, edit, false, published.subject);

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent)) {
      return { status: "absent" };
    }

    const step = KeyDocument.lastStep(steps);

    if (step.kind === "key") {
      const map = descent.container as KeyedSection;

      if (!map.has(step.name)) {
        return { status: "absent" };
      }

      map.remove(step.name);

      return { status: "ok", changed: true };
    }

    const list = descent.container as KeyedList;
    const index = KeyDocument.entryIndex(list, step);

    if (index === -1) {
      return { status: "absent" };
    }

    list.removeAt(index);

    if (list.items().length === 0 && descent.holder !== null) {
      descent.holder.section.remove(descent.holder.name);
    }

    return { status: "ok", changed: true };
  }

  addSection(section: string): DocumentEdit {
    const published = this.published;
    const base = this.sectionOf(section);

    if (KeyDocument.isFailure(base)) {
      return base;
    }

    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    const doc = opened.doc;
    const edit = KeyEditRules.over(published).stepsFor(base.typed);
    const steps = edit.list();
    const step = KeyDocument.lastStep(steps);
    const probe = KeyDocument.descend(doc, edit, false, published.subject);

    if ("refused" in probe) {
      return KeyDocument.refuse(probe.refused);
    }

    if ("container" in probe) {
      if (
        step.kind === "entry" &&
        KeyDocument.entryIndex(probe.container as KeyedList, step) !== -1
      ) {
        return { status: "ok", changed: false };
      }

      if (step.kind === "key") {
        const existing = (probe.container as KeyedSection).get(step.name);

        if (existing.kind === "section") {
          return { status: "ok", changed: false };
        }

        if (existing.kind !== "empty") {
          return KeyDocument.refuse(
            ExistingNode.of(existing.kind).notASectionRefusal(section),
          );
        }
      }
    }

    const descent = KeyDocument.descend(doc, edit, true, published.subject);

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent)) {
      return KeyDocument.refuse(
        EditedKey.of(section).unreachableRefusal("add-section"),
      );
    }

    if (step.kind === "key") {
      (descent.container as KeyedSection).setSection(step.name, true);
    }

    if (step.kind === "entry") {
      (descent.container as KeyedList).addEntry(step.identity, step.name);
    }

    return { status: "ok", changed: true };
  }

  get(key: string): KeyReadOutcome {
    const published = this.published;
    const parsed = ConfigKey.parse(key, "key");

    if ("reason" in parsed) {
      return KeyDocument.refuse(parsed.reason);
    }

    const typed = parsed.key.segments();
    const entry = KeyEditRules.over(published).resolveKey(typed);

    if (!("found" in entry)) {
      return KeyDocument.refuse(entry.reason);
    }

    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    const edit = KeyEditRules.over(published).stepsFor(typed);
    const steps = edit.list();
    const descent = KeyDocument.descend(
      opened.doc,
      edit,
      false,
      published.subject,
    );

    if ("refused" in descent) {
      return KeyDocument.refuse(descent.refused);
    }

    if (!("container" in descent) || descent.container.kind !== "section") {
      return { status: "absent" };
    }

    const value = descent.container.get(KeyDocument.lastStep(steps).name);

    if (value.kind === "empty") {
      return { status: "absent" };
    }

    if (value.kind === "scalar") {
      return { status: "ok", lines: [String(value.value)] };
    }

    if (value.kind === "list") {
      return {
        status: "ok",
        lines: value.items().map((item) => ListedValue.ofItem(item).text()),
      };
    }

    return KeyDocument.refuse(EditedKey.of(key).sectionRefusal());
  }

  list(): Listing {
    const published = this.published;
    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return { lines: [], skipped: [opened.refused] };
    }

    const lines: string[] = [];
    const skipped: string[] = [];

    const walk = (
      map: KeyedSection,
      prefix: string[],
      hidden?: string,
    ): void => {
      const entries = map.entries();

      if (
        prefix.length > 0 &&
        entries.every((entry) => entry.name === hidden)
      ) {
        lines.push(`${prefix.join(".")}=`);
      }

      for (const { name, node } of entries) {
        if (name === hidden) {
          continue;
        }

        const path = [...prefix, name];
        const label = path.join(".");

        if (new UnlistableName().isSatisfiedBy(name)) {
          skipped.push(label);
        } else if (node.kind === "section") {
          walk(node, path);
        } else if (node.kind === "list") {
          walkList(node, path);
        } else if (node.kind === "scalar" || node.kind === "empty") {
          lines.push(`${label}=${KeyDocument.scalarText(node)}`);
        }
      }
    };

    const walkList = (list: KeyedList, path: string[]): void => {
      for (const item of list.items()) {
        if (
          item.kind === "section" &&
          ForbidList.in(published.subject).isSatisfiedBy(path)
        ) {
          lines.push(`forbid=${item.json()}`);

          continue;
        }

        if (item.kind !== "section") {
          lines.push(`${path.join(".")}=${KeyDocument.scalarText(item)}`);

          continue;
        }

        const lookup = KeyLookup.of(published);
        const sections = lookup.findSection([
          ...path,
          lookup.entryNameFor(path, (identity) =>
            KeyDocument.scalarText(item.get(identity)),
          ),
        ]);

        if (!("found" in sections) || sections.found.shape !== "list-entry") {
          skipped.push(path.join("."));

          return;
        }

        const identity = sections.found.identity as string;

        walk(
          item,
          [...path, KeyDocument.scalarText(item.get(identity))],
          identity,
        );
      }
    };

    const root = opened.doc.root();

    if (root.kind === "section") {
      walk(root, []);
    }

    return { lines, skipped: [...new Set(skipped)] };
  }

  emit(): string {
    const opened = this.opened.get("document");

    if (opened === undefined) {
      throw new Error("emit before any edit opened the document");
    }

    return opened.emit();
  }

  private openAs(subject: string): Opened {
    const held = this.opened.get("document");

    if (held !== undefined) {
      return { doc: held };
    }

    const opened = this.open(subject);

    if ("refused" in opened) {
      return opened;
    }

    this.opened.set("document", opened);

    return { doc: opened };
  }

  private prepare(
    key: string,
  ):
    | { typed: string[]; entry: PublishedKey; doc: KeyedDocument }
    | DocumentEdit {
    const published = this.published;
    const parsed = ConfigKey.parse(key, "key");

    if ("reason" in parsed) {
      return KeyDocument.refuse(parsed.reason);
    }

    const typed = parsed.key.segments();
    const entry = KeyEditRules.over(published).resolveKey(typed);
    const retired = EditedKey.of(key).retiredWriteRefusal("found" in entry);

    if (retired !== null) {
      return KeyDocument.refuse(retired);
    }

    if (!("found" in entry)) {
      return KeyDocument.refuse(entry.reason);
    }

    if (entry.found.retired !== undefined) {
      return KeyDocument.refuse(`${key} is retired: ${entry.found.retired}`);
    }

    const opened = this.openAs(published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    return { typed, entry: entry.found, doc: opened.doc };
  }

  private sectionOf(
    section: string,
  ): { typed: string[]; found: PublishedSection } | DocumentEdit {
    const parsed = ConfigKey.parse(section, "section");

    if ("reason" in parsed) {
      return KeyDocument.refuse(parsed.reason);
    }

    const typed = parsed.key.segments();
    const found = KeyEditRules.over(this.published).resolveSection(
      section,
      typed,
    );

    return "found" in found
      ? { typed, found: found.found }
      : KeyDocument.refuse(found.reason);
  }

  private unsetRetired(path: readonly string[]): DocumentEdit {
    const opened = this.openAs(this.published.subject);

    if ("refused" in opened) {
      return KeyDocument.refuse(opened.refused);
    }

    const sections = (depth: number): KeyedSection | null => {
      let at: KeyedNode = opened.doc.root();

      for (const step of path.slice(0, depth)) {
        if (at.kind !== "section") {
          return null;
        }

        at = at.get(step);
      }

      return at.kind === "section" ? at : null;
    };

    const parent = sections(path.length - 1);
    const leaf = path[path.length - 1] as string;

    if (parent === null || !parent.has(leaf)) {
      return { status: "absent" };
    }

    parent.remove(leaf);

    for (let depth = path.length - 1; depth > 0; depth -= 1) {
      const holder = sections(depth);

      if (holder === null || holder.names().length > 0) {
        break;
      }

      const above = sections(depth - 1) as KeyedSection;

      above.remove(path[depth - 1] as string);
    }

    return { status: "ok", changed: true };
  }

  private unsetForbidRule(
    map: KeyedSection,
    name: string,
    existing: KeyedList,
    raw: string,
  ): DocumentEdit {
    const wanted = ForbidRuleValue.of(raw).rule();

    const at = existing
      .items()
      .findIndex((item) => item.kind === "section" && item.json() === wanted);

    if (at === -1) {
      return { status: "absent" };
    }

    existing.removeAt(at);

    if (existing.items().length === 0) {
      map.remove(name);
    }

    return { status: "ok", changed: true };
  }

  static refuse(reason: string): { status: "refused"; reason: string } {
    return { status: "refused", reason };
  }

  static isFailure(value: unknown): value is DocumentEdit {
    return typeof value === "object" && value !== null && "status" in value;
  }

  static entryIndex(list: KeyedList, step: Step & { kind: "entry" }): number {
    return list.items().findIndex((item) => {
      if (item.kind !== "section") {
        return false;
      }

      const identity = item.get(step.identity);

      return identity.kind === "scalar" && String(identity.value) === step.name;
    });
  }

  static lastStep(steps: Step[]): Step {
    return steps[steps.length - 1] as Step;
  }

  static scalarText(node: KeyedNode): string {
    return node.kind === "scalar"
      ? ListedValue.ofScalar(node.value).text()
      : "";
  }

  static descend(
    doc: KeyedDocument,
    edit: EditSteps,
    create: boolean,
    subject: string,
  ): Descent {
    const steps = edit.list();
    let node: KeyedNode = doc.root();
    let place = (kind: "section" | "list"): KeyedSection | KeyedList =>
      doc.createRoot(kind);
    let holder: Holder = null;

    for (const [at, step] of steps.entries()) {
      const wantSeq = step.kind === "entry";

      if (
        create &&
        !wantSeq &&
        node.kind === "scalar" &&
        typeof node.value === "boolean" &&
        edit.holdsSettingsAt(at)
      ) {
        node = place("section");
      }

      if (node.kind === "empty") {
        if (!create) {
          return { absent: true };
        }

        node = place(wantSeq ? "list" : "section");
      }

      if (wantSeq ? node.kind !== "list" : node.kind !== "section") {
        const parent = steps
          .slice(0, at)
          .map((entry) => entry.name)
          .join(".");

        return {
          refused: ExistingNode.of(node.kind).descentRefusal({
            parent,
            subject,
            wantsList: wantSeq,
          }),
        };
      }

      const container = node as KeyedSection | KeyedList;

      if (create) {
        container.unflow();
      }

      if (at === steps.length - 1) {
        return { container, holder };
      }

      if (step.kind === "key") {
        const section = container as KeyedSection;

        holder = { section, name: step.name };
        place = (kind) =>
          kind === "section"
            ? section.setSection(step.name, false)
            : section.setList(step.name);
        node = section.get(step.name);

        continue;
      }

      const list = container as KeyedList;
      let index = KeyDocument.entryIndex(list, step);

      if (index === -1) {
        if (!create) {
          return { absent: true };
        }

        list.addEntry(step.identity, step.name);
        index = list.items().length - 1;
      }

      const item = list.items()[index] as KeyedNode;

      place = () => item as KeyedSection;
      node = item;
    }

    return { absent: true };
  }
}
