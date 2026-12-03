import { InvalidRequest } from "../invalid-request.js";
import { Neighbours } from "../neighbours.js";
import type { Repository } from "../repository.js";
import { GitRef } from "../shared/git-ref.value-object.js";
import { type ChangeKind, ChangeName } from "./change-name.value-object.js";
import { type ChangeFacts, StaleReason } from "./stale-reason.value-object.js";
import { ViewNotes } from "./view-notes.value-object.js";
import { type Rename, ViewStaleness } from "./view-staleness.value-object.js";

export type ViewStep =
  | { readonly kind: "pick"; readonly module: string }
  | { readonly kind: "rule"; readonly relation: "folder"; readonly of: string }
  | {
      readonly kind: "rule";
      readonly relation: "uses" | "used-by";
      readonly of: string;
      readonly within?: string;
    }
  | { readonly kind: "fold"; readonly folder: string }
  | { readonly kind: "focus"; readonly folder: string }
  | { readonly kind: "left-out"; readonly module: string };

export interface Note {
  readonly text: string;
  readonly by: string;
}

export interface ViewNote {
  readonly module: string;
  readonly text: string;
  readonly by: string;
}

export interface ViewChangeInput {
  readonly base: string;
  readonly head: string;
  readonly name?: string;
  readonly kind?: ChangeKind;
}

export interface ViewChange extends ViewChangeInput {
  readonly kind: ChangeKind;
}

export type ProposedKind =
  | "new"
  | "changes"
  | "moves"
  | "moves-and-changes"
  | "removed";

export type MemberProposedKind = "new" | "changes" | "removed";

export interface ViewProposedChange {
  readonly module: string;
  readonly member?: string;
  readonly kind: ProposedKind;
  readonly from?: string;
}

export interface Ghost {
  readonly from: string;
  readonly to: string;
}

export interface ResolvedMemberEntry {
  readonly module: string;
  readonly member: string;
  readonly kind: MemberProposedKind;
  readonly inScan: boolean;
}

export interface ResolvedMembers {
  readonly byModule: Map<string, ResolvedMemberEntry[]>;
  readonly warnings: string[];
}

export interface UnresolvedStep {
  readonly step: number;
  readonly kind: ViewStep["kind"];
  readonly path: string;
  readonly what: "module" | "folder";
}

export interface ResolvedView {
  readonly modules: string[];
  readonly planned: string[];
  readonly ghosts: Ghost[];
  readonly folded: string[];
  readonly focus: string | null;
  readonly unresolved: UnresolvedStep[];
}

export type RefreshFacts = {
  readonly missing: readonly {
    readonly step: number;
    readonly kind: ViewStep["kind"];
    readonly renamedTo: string | null;
  }[];
  readonly newlyRelevant: readonly string[] | null;
};

export interface FixedPick {
  readonly step: number;
  readonly from: string;
  readonly to: string;
}

export interface ViewFields {
  readonly schema_version: 1 | 2 | 3 | 4;
  readonly change?: ViewChangeInput;
  readonly plan?: true;
  readonly proposed?: readonly ViewProposedChange[];
  readonly title?: string;
  readonly description: string;
  readonly commit: string | null;
  readonly note?: Note;
  readonly module_notes?: Readonly<Record<string, Note>>;
  readonly notes?: readonly ViewNote[];
  readonly steps: readonly ViewStep[];
}

export class View implements ViewFields {
  declare readonly schema_version: 1 | 2 | 3 | 4;
  declare readonly change?: ViewChange;
  declare readonly plan?: true;
  declare readonly proposed?: readonly ViewProposedChange[];
  declare readonly title?: string;
  declare readonly description: string;
  declare readonly commit: string | null;
  declare readonly note?: Note;
  declare readonly module_notes?: Readonly<Record<string, Note>>;
  declare readonly notes?: readonly ViewNote[];
  declare readonly steps: readonly ViewStep[];

  static readonly PROPOSED_KINDS: ProposedKind[] = [
    "new",
    "changes",
    "moves",
    "moves-and-changes",
    "removed",
  ];

  static readonly MEMBER_PROPOSED_KINDS: MemberProposedKind[] = [
    "new",
    "changes",
    "removed",
  ];

  private constructor(fields: ViewFields) {
    Object.assign(
      this,
      fields.change === undefined
        ? fields
        : { ...fields, change: View.withKind(fields.change) },
    );
  }

  static of(fields: ViewFields): View {
    return new View(fields);
  }

  private static withKind(change: ViewChangeInput): ViewChange {
    return {
      ...change,
      kind:
        change.kind ??
        (change.name === undefined
          ? { kind: "other" }
          : ChangeName.of(change.name).kind(GitRef.of(change.head))),
    };
  }

  static movesKind(kind: ProposedKind): boolean {
    return kind === "moves" || kind === "moves-and-changes";
  }

  static onView(resolved: ResolvedView, target: string): boolean {
    const entries = [...resolved.modules, ...resolved.planned];

    if (target.endsWith("/")) {
      const folder = View.folderOf(target);

      return entries.some((entry) => Neighbours.under(entry, folder));
    }

    return entries.includes(target);
  }

  static folderOf(text: string): string {
    return text.replace(/\/+$/, "");
  }

  static describeStep(step: ViewStep): string {
    switch (step.kind) {
      case "pick":
        return `pick ${step.module}`;
      case "left-out":
        return `left-out ${step.module}`;
      case "fold":
        return `fold ${step.folder}`;
      case "focus":
        return `focus ${step.folder}`;
      case "rule":
        return `rule ${step.relation} ${step.of}${step.relation !== "folder" && step.within !== undefined ? ` within ${step.within}` : ""}`;
    }
  }

  static memberReference(module: string, member: string): string {
    return `${module}#${member}`;
  }

  static splitMemberReference(
    reference: string,
  ): { module: string; member: string } | null {
    const at = reference.lastIndexOf("#");

    if (at <= 0 || at === reference.length - 1) {
      return null;
    }

    return { module: reference.slice(0, at), member: reference.slice(at + 1) };
  }

  static splitMember(member: string): { name: string; method: string | null } {
    const dot = member.indexOf(".");

    return dot < 0
      ? { name: member, method: null }
      : { name: member.slice(0, dot), method: member.slice(dot + 1) };
  }

  static proposedKey(entry: { module: string; member?: string }): string {
    return entry.member === undefined
      ? entry.module
      : `${entry.module}#${entry.member}`;
  }

  static orderedProposed(proposed: ViewProposedChange): ViewProposedChange {
    return {
      module: proposed.module,
      ...(proposed.member === undefined ? {} : { member: proposed.member }),
      kind: proposed.kind,
      ...(proposed.from === undefined ? {} : { from: proposed.from }),
    };
  }

  static orderedStep(step: ViewStep): ViewStep {
    switch (step.kind) {
      case "pick":
      case "left-out":
        return { kind: step.kind, module: step.module };
      case "fold":
      case "focus":
        return { kind: step.kind, folder: step.folder };
      case "rule":
        return step.relation === "folder"
          ? { kind: "rule", relation: "folder", of: step.of }
          : {
              kind: "rule",
              relation: step.relation,
              of: step.of,
              ...(step.within === undefined ? {} : { within: step.within }),
            };
    }
  }

  static lastProposedPerModule(
    proposed: readonly ViewProposedChange[],
  ): ViewProposedChange[] {
    const lastIndex = new Map<string, number>();

    proposed.forEach((entry, index) => {
      lastIndex.set(View.proposedKey(entry), index);
    });

    return proposed.filter(
      (entry, index) => lastIndex.get(View.proposedKey(entry)) === index,
    );
  }

  clone(): View {
    return new View({ ...this });
  }

  refreshed(
    facts: RefreshFacts,
    isOpen: (module: string) => boolean,
    commit: string | null,
  ): View {
    const dropped = new Set(facts.missing.map((missing) => missing.step));
    const replaced = new Map(
      facts.missing.flatMap((missing) =>
        missing.kind === "pick" &&
        missing.renamedTo !== null &&
        isOpen(missing.renamedTo)
          ? [[missing.step, missing.renamedTo] as const]
          : [],
      ),
    );
    const picked = new Set(
      this.steps.flatMap((item) => (item.kind === "pick" ? [item.module] : [])),
    );
    const steps: ViewStep[] = [];

    this.steps.forEach((item, index) => {
      const target = replaced.get(index + 1);

      if (target !== undefined) {
        if (!picked.has(target)) {
          picked.add(target);
          steps.push({ kind: "pick", module: target });
        }
      } else if (!dropped.has(index + 1)) {
        steps.push(item);
      }
    });

    for (const id of facts.newlyRelevant ?? []) {
      if (isOpen(id) && !picked.has(id)) {
        picked.add(id);
        steps.push({ kind: "pick", module: id });
      }
    }

    return this.with({ commit, steps });
  }

  with(changes: Partial<ViewFields>): View {
    const merged = { ...this, ...changes } as unknown as Record<
      string,
      unknown
    >;

    for (const key of Object.keys(merged)) {
      if (merged[key] === undefined) {
        delete merged[key];
      }
    }

    return new View(merged as unknown as ViewFields);
  }

  noteList(): ViewNote[] {
    return new ViewNotes(this.rawNotes()).lastPerPath();
  }

  noteWarnings(): string[] {
    const all = this.rawNotes();
    const dropped = all.length - new ViewNotes(all).lastPerPath().length;

    if (dropped === 0) {
      return [];
    }

    const counts = new Map<string, number>();

    for (const note of all) {
      counts.set(note.module, (counts.get(note.module) ?? 0) + 1);
    }

    const repeated = [...counts]
      .filter(([, count]) => count > 1)
      .map(([path]) => path);

    return [
      `view holds ${dropped} ${dropped === 1 ? "note" : "notes"} on ${repeated.join(", ")}; kept the last on each`,
    ];
  }

  proposedList(): ViewProposedChange[] {
    return this.proposedChanges();
  }

  moduleProposed(): ViewProposedChange[] {
    return this.proposedChanges().filter((entry) => entry.member === undefined);
  }

  memberProposed(): ViewProposedChange[] {
    return this.proposedChanges().filter((entry) => entry.member !== undefined);
  }

  migrated(): View {
    const notes = this.noteList();

    return View.of({
      schema_version: 4,
      ...(this.title === undefined ? {} : { title: this.title }),
      description: this.description,
      commit: this.commit,
      ...(this.change === undefined
        ? {}
        : {
            change: {
              base: this.change.base,
              head: this.change.head,
              ...(this.change.name === undefined
                ? {}
                : { name: this.change.name }),
            },
          }),
      ...(this.plan === true ? { plan: true as const } : {}),
      ...(notes.length === 0 ? {} : { notes }),
      ...(this.plan === true && this.proposed !== undefined
        ? { proposed: this.proposedChanges() }
        : {}),
      steps: this.steps,
    });
  }

  document(): ViewFields {
    const migrated = this.migrated();

    return {
      schema_version: 4,
      ...(migrated.title === undefined ? {} : { title: migrated.title }),
      description: migrated.description,
      commit: migrated.commit,
      ...(migrated.change === undefined
        ? {}
        : {
            change: {
              base: migrated.change.base,
              head: migrated.change.head,
              ...(migrated.change.name === undefined
                ? {}
                : { name: migrated.change.name }),
            },
          }),
      ...(migrated.plan === true ? { plan: true as const } : {}),
      ...(migrated.notes === undefined
        ? {}
        : { notes: new ViewNotes(migrated.notes).ordered() }),
      ...(migrated.proposed === undefined
        ? {}
        : { proposed: migrated.proposed.map(View.orderedProposed) }),
      steps: migrated.steps.map(View.orderedStep),
    };
  }

  sameContent(other: View): boolean {
    return JSON.stringify(this.document()) === JSON.stringify(other.document());
  }

  holdsMember(repository: Repository, module: string, member: string): boolean {
    const { name, method } = View.splitMember(member);

    for (const entry of repository.files) {
      if (entry.path !== module) {
        continue;
      }

      for (const held of entry.members) {
        if (held.name !== name) {
          continue;
        }

        if (
          method === null ||
          (held.methods ?? []).some((m) => m.name === method)
        ) {
          return true;
        }
      }
    }

    return false;
  }

  resolveMembers(repository: Repository): ResolvedMembers {
    const byModule = new Map<string, ResolvedMemberEntry[]>();
    const warnings: string[] = [];

    if (this.plan !== true) {
      return { byModule, warnings };
    }

    const resolved = this.resolve(repository);
    const onView = new Set(resolved.modules);
    const moduleEntries = new Map(
      this.moduleProposed().map((entry) => [entry.module, entry]),
    );

    for (const entry of this.memberProposed()) {
      const member = entry.member as string;
      const reference = View.memberReference(entry.module, member);
      const wholly = moduleEntries.get(entry.module);

      if (resolved.planned.includes(entry.module)) {
        warnings.push(
          `proposed change on ${reference} is not drawn: ${entry.module} is planned`,
        );

        continue;
      }

      if (
        wholly !== undefined &&
        (wholly.kind === "new" || wholly.kind === "removed")
      ) {
        warnings.push(
          `proposed change on ${reference} is not drawn: ${entry.module} is wholly ${wholly.kind}`,
        );

        continue;
      }

      if (!onView.has(entry.module)) {
        warnings.push(
          `proposed change on ${reference} is not drawn: the file is not on the view`,
        );

        continue;
      }

      const inScan = this.holdsMember(repository, entry.module, member);

      if (!inScan && entry.kind !== "new") {
        warnings.push(
          `proposed change on ${reference} is not drawn: the member is not in the scan`,
        );

        continue;
      }

      const list = byModule.get(entry.module) ?? [];

      list.push({
        module: entry.module,
        member,
        kind: entry.kind as MemberProposedKind,
        inScan,
      });
      byModule.set(entry.module, list);
    }

    return { byModule, warnings };
  }

  proposedWarnings(resolved: ResolvedView, repository?: Repository): string[] {
    const all = this.proposed ?? [];
    const warnings: string[] = [];
    const dropped = all.length - View.lastProposedPerModule(all).length;

    if (dropped > 0) {
      const counts = new Map<string, number>();

      for (const entry of all) {
        const key = View.proposedKey(entry);

        counts.set(key, (counts.get(key) ?? 0) + 1);
      }

      const repeated = [...counts]
        .filter(([, count]) => count > 1)
        .map(([path]) => path);

      warnings.push(
        `view holds ${dropped} ${dropped === 1 ? "proposed change" : "proposed changes"} on ${repeated.join(", ")}; kept the last on each`,
      );
    }

    const present = new Set([...resolved.modules, ...resolved.planned]);

    for (const entry of this.moduleProposed()) {
      if (!present.has(entry.module)) {
        warnings.push(
          `proposed change on ${entry.module} is not drawn: the file is not on the view`,
        );
      }
    }

    if (repository !== undefined) {
      warnings.push(...this.resolveMembers(repository).warnings);
    }

    return warnings;
  }

  staleReasons(
    unresolved: readonly UnresolvedStep[],
    facts: ChangeFacts | null,
  ): StaleReason[] {
    const reasons: StaleReason[] = unresolved.map((pick) =>
      StaleReason.of({
        kind: "pick-unresolved",
        step: pick.step,
        path: pick.path,
      }),
    );

    if (facts !== null && this.change !== undefined) {
      if (facts.headCommit === null) {
        reasons.push(
          StaleReason.of({
            kind: "head-missing",
            head: GitRef.of(this.change.head),
          }),
        );
      } else if (facts.merged) {
        reasons.push(
          StaleReason.of({
            kind: "merged",
            head: GitRef.of(this.change.head),
            base: GitRef.of(this.change.base),
          }),
        );
      }
    }

    return reasons;
  }

  matchesScan(repository: Repository): boolean {
    return this.commit !== null && this.commit === repository.currentCommit();
  }

  resolve(repository: Repository): ResolvedView {
    const modules = Neighbours.moduleNames(repository);
    const neighbours = new Neighbours(repository, modules);
    const known = new Set(modules);
    const hasFolder = (folder: string) =>
      modules.some((module) => Neighbours.under(module, folder));
    const picked = new Set<string>();
    const ruled = new Set<string>();
    const leftOut = new Set<string>();
    const folded: string[] = [];
    const unresolved: UnresolvedStep[] = [];
    let focus: string | null = null;

    this.steps.forEach((step, index) => {
      const missing = (target: string, what: "module" | "folder") => {
        unresolved.push({
          step: index + 1,
          kind: step.kind,
          path: target,
          what,
        });
      };

      switch (step.kind) {
        case "pick":
          if (known.has(step.module)) {
            picked.add(step.module);
          } else {
            missing(step.module, "module");
          }

          break;
        case "left-out":
          leftOut.add(step.module);

          break;
        case "fold":
        case "focus":
          if (!hasFolder(step.folder)) {
            missing(step.folder, "folder");
          } else if (step.kind === "fold") {
            folded.push(step.folder);
          } else {
            focus = step.folder;
          }

          break;
        case "rule": {
          const anchorIsFolder = step.relation === "folder";
          const anchorExists = anchorIsFolder
            ? hasFolder(step.of)
            : known.has(step.of);
          const withinMissing =
            step.relation !== "folder" &&
            step.within !== undefined &&
            !hasFolder(step.within);

          if (!anchorExists) {
            missing(step.of, anchorIsFolder ? "folder" : "module");
          }

          if (withinMissing) {
            missing(step.within as string, "folder");
          }

          if (!anchorExists || withinMissing) {
            break;
          }

          if (step.relation === "folder") {
            for (const module of modules) {
              if (Neighbours.under(module, step.of)) {
                ruled.add(module);
              }
            }
          } else {
            const rows =
              step.relation === "uses"
                ? neighbours.usesOf(step.of)
                : neighbours.usedByOf(step.of);

            for (const row of rows) {
              if (
                row.id !== step.of &&
                (step.within === undefined ||
                  Neighbours.under(row.id, step.within))
              ) {
                ruled.add(row.id);
              }
            }
          }

          break;
        }
      }
    });

    for (const module of leftOut) {
      ruled.delete(module);
    }

    const onView = [...new Set([...picked, ...ruled])].sort((a, b) =>
      a.localeCompare(b),
    );
    const onViewSet = new Set(onView);
    const planned: string[] = [];
    const ghosts: Ghost[] = [];

    if (this.plan === true) {
      for (const entry of this.moduleProposed()) {
        const isPlanned =
          !known.has(entry.module) &&
          !leftOut.has(entry.module) &&
          (entry.kind === "new" || View.movesKind(entry.kind));

        if (isPlanned) {
          planned.push(entry.module);
        }

        if (
          View.movesKind(entry.kind) &&
          entry.from !== undefined &&
          (isPlanned || onViewSet.has(entry.module))
        ) {
          ghosts.push({ from: entry.from, to: entry.module });
        }
      }

      planned.sort((a, b) => a.localeCompare(b));
    }

    return { modules: onView, planned, ghosts, folded, focus, unresolved };
  }

  hasStep(step: ViewStep): boolean {
    const wanted = JSON.stringify(View.orderedStep(step));

    return this.steps.some(
      (existing) => JSON.stringify(View.orderedStep(existing)) === wanted,
    );
  }

  withStep(step: ViewStep): View {
    return this.hasStep(step)
      ? this
      : this.with({ steps: [...this.steps, step] });
  }

  focusedOn(folder: string): View {
    const step: ViewStep = { kind: "focus", folder };
    const position = this.steps.findIndex(
      (existing) => existing.kind === "focus",
    );

    return this.with({
      steps:
        position === -1
          ? [...this.steps, step]
          : this.steps.map((existing, index) =>
              index === position ? step : existing,
            ),
    });
  }

  picking(
    modules: readonly string[],
    targets: readonly string[],
  ): { view: View; added: number } {
    const picked = new Set(this.pickedModules());
    const added = modules.filter((module) => !picked.has(module));
    const kept = this.steps.filter(
      (step) => !(step.kind === "left-out" && targets.includes(step.module)),
    );

    return {
      view: this.with({
        steps: [
          ...kept,
          ...added.map((module) => ({ kind: "pick" as const, module })),
        ],
      }),
      added: added.length,
    };
  }

  withoutFolderStep(kind: "fold" | "focus", folder: string): View | null {
    const kept = this.steps.filter(
      (step) => !(step.kind === kind && step.folder === folder),
    );

    return kept.length === this.steps.length
      ? null
      : this.with({ steps: kept });
  }

  withoutRule(
    relation: string,
    of: string,
    within: string | undefined,
  ): View | null {
    const kept = this.steps.filter(
      (step) =>
        !(
          step.kind === "rule" &&
          step.relation === relation &&
          step.of === of &&
          (step.relation === "folder" ? undefined : step.within) === within
        ),
    );

    return kept.length === this.steps.length
      ? null
      : this.with({ steps: kept });
  }

  takenOff(module: string, repository: Repository): View {
    const unpicked = this.with({
      steps: this.steps.filter(
        (step) => !(step.kind === "pick" && step.module === module),
      ),
    });

    return unpicked.resolve(repository).modules.includes(module)
      ? unpicked.with({
          steps: [...unpicked.steps, { kind: "left-out", module }],
        })
      : unpicked;
  }

  withRenamedPicks(renames: ReadonlyMap<number, string>): {
    view: View;
    fixed: FixedPick[];
  } {
    const fixed: FixedPick[] = [];
    const steps: ViewStep[] = [];
    const picked = new Set(this.pickedModules());

    this.steps.forEach((step, index) => {
      const to = renames.get(index + 1);

      if (step.kind !== "pick" || to === undefined) {
        steps.push(step);

        return;
      }

      fixed.push({ step: index + 1, from: step.module, to });

      if (!picked.has(to)) {
        picked.add(to);
        steps.push({ kind: "pick", module: to });
      }
    });

    const renamed = new Map(fixed.map(({ from, to }) => [from, to]));
    const migrated = this.migrated();

    return {
      view: migrated.with({
        steps,
        ...(migrated.proposed === undefined
          ? {}
          : {
              proposed: View.lastProposedPerModule(
                migrated.proposed.map((entry) => ({
                  ...entry,
                  module: renamed.get(entry.module) ?? entry.module,
                  ...(entry.from === undefined
                    ? {}
                    : { from: renamed.get(entry.from) ?? entry.from }),
                })),
              ),
            }),
        ...(migrated.notes === undefined
          ? {}
          : {
              notes: new ViewNotes(
                migrated.notes.map((note) => ({
                  ...note,
                  module: renamed.get(note.module) ?? note.module,
                })),
              ).lastPerPath(),
            }),
      }),
      fixed,
    };
  }

  withNotes(notes: readonly ViewNote[]): View {
    return this.migrated().with({
      notes: notes.length === 0 ? undefined : notes,
    });
  }

  withProposed(
    entry: ViewProposedChange | null,
    module: string,
    member?: string,
  ): View {
    const migrated = this.migrated();
    const kept = migrated
      .proposedList()
      .filter((e) => !(e.module === module && e.member === member));
    const next = entry === null ? kept : [...kept, entry];

    return migrated.with({ proposed: next.length === 0 ? undefined : next });
  }

  withoutMemberEntries(module: string): { view: View; dropped: number } {
    const migrated = this.migrated();
    const all = migrated.proposedList();
    const kept = all.filter(
      (e) => !(e.module === module && e.member !== undefined),
    );

    return {
      view: migrated.with({ proposed: kept.length === 0 ? undefined : kept }),
      dropped: all.length - kept.length,
    };
  }

  titled(title: string | undefined): View {
    return this.migrated().with({ title });
  }

  described(description: string): View {
    return this.migrated().with({ description });
  }

  asPlan(): View {
    return this.migrated().with({ plan: true });
  }

  withoutPlan(): View {
    return this.migrated().with({ plan: undefined, proposed: undefined });
  }

  withChange(change: ViewChangeInput | undefined): View {
    return this.migrated().with({ change });
  }

  requirePlan(what: string): void {
    if (this.plan !== true) {
      throw new InvalidRequest([`${what} applies only to a plan`]);
    }
  }

  requireNoMemberEntries(entry: ViewProposedChange): void {
    if (
      entry.member === undefined &&
      (entry.kind === "new" || entry.kind === "removed") &&
      this.memberProposed().some((e) => e.module === entry.module)
    ) {
      throw new InvalidRequest([
        `${entry.module} is wholly ${entry.kind}; mark the file only`,
      ]);
    }
  }

  requireMemberTarget(repository: Repository, entry: ViewProposedChange): void {
    const resolved = this.resolve(repository);
    const own = this.moduleProposed().find((e) => e.module === entry.module);

    if (resolved.planned.includes(entry.module)) {
      throw new InvalidRequest([
        `${entry.module} is wholly new; mark the file only`,
      ]);
    }

    if (own !== undefined && (own.kind === "new" || own.kind === "removed")) {
      throw new InvalidRequest([
        `${entry.module} is wholly ${own.kind}; mark the file only`,
      ]);
    }

    if (!Neighbours.moduleNames(repository).includes(entry.module)) {
      throw new InvalidRequest([`no such file: ${entry.module}`]);
    }

    const member = entry.member as string;

    if (
      entry.kind !== "new" &&
      !this.holdsMember(repository, entry.module, member)
    ) {
      throw new InvalidRequest([
        `no such member: ${View.memberReference(entry.module, member)}`,
      ]);
    }
  }

  staleness(input: {
    now: Repository;
    before: Repository | null;
    renames: readonly Rename[];
    reason?: string | null;
  }): ViewStaleness {
    const { now, before: earlier, renames, reason = null } = input;
    const resolved = this.resolve(now);
    const current = new Set(Neighbours.moduleNames(now));
    const missing = resolved.unresolved.map((entry) => ({
      step: entry.step,
      kind: entry.kind,
      path: entry.path,
      renamedTo:
        entry.kind === "pick"
          ? (renames.find(
              (rename) => rename.from === entry.path && current.has(rename.to),
            )?.to ?? null)
          : null,
    }));

    if (this.matchesScan(now)) {
      return new ViewStaleness({
        missing,
        changed: { removed: [], added: [] },
        newlyRelevant: [],
        unavailable: null,
      });
    }

    if (earlier === null) {
      return new ViewStaleness({
        missing,
        changed: null,
        newlyRelevant: null,
        unavailable:
          this.commit === null
            ? "view has no commit"
            : `commit ${this.commit} could not be scanned${reason === null ? "" : `: ${reason}`}`,
      });
    }

    const before = new Set(Neighbours.moduleNames(earlier));
    const among = new Set(resolved.modules.filter((id) => before.has(id)));

    return new ViewStaleness({
      missing,
      changed: now.edgeChangesSince(earlier, among),
      newlyRelevant: now.newNeighboursOf(earlier, new Set(resolved.modules)),
      unavailable: null,
    });
  }

  private pickedModules(): string[] {
    return this.steps.flatMap((step) =>
      step.kind === "pick" ? [step.module] : [],
    );
  }

  private proposedChanges(): ViewProposedChange[] {
    return View.lastProposedPerModule(this.proposed ?? []).map(
      View.orderedProposed,
    );
  }

  private rawNotes(): ViewNote[] {
    if (this.schema_version >= 3) {
      return (this.notes ?? []).map((note) => ({ ...note }));
    }

    if (this.schema_version === 2) {
      return Object.entries(this.module_notes ?? {})
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([module, note]) => ({ module, text: note.text, by: note.by }));
    }

    return [];
  }
}
