import {
  Repository as EmptyRepository,
  type Repository,
  ScanUnion,
  View,
  ViewName,
  viewStaleness,
} from "@recognizer/core";
import { ChangeClassification, MarkedChanges, MemberMarks } from "recognizer";
import { parseViewFile } from "../../../cli/src/adapters/filesystem/view-translator";
import type {
  ChangeRange,
  RangeChange,
  RangeMembers,
  ReadOutcome,
  ViewsPort,
} from "../../src/views-port";
import { type DocScan, repositoryFrom } from "./repository-from";

export { ChangeClassification, MarkedChanges };

function asRepository(value: Repository | DocScan[]): Repository {
  return Array.isArray(value) ? repositoryFrom(value) : value;
}

type MarksOutcome = ReadOutcome<ReturnType<typeof MarkedChanges.of>>;

export type FakeViews = ViewsPort & {
  marksOf(base: string, head: string): Promise<MarksOutcome>;
  files: Map<string, string>;
  copied: string[];
  pending: string[];
  renames: { from: string; to: string }[];
  renamed: { from: string; to: string }[];
  scansByCommit: Map<string, Repository | DocScan[] | null>;
  ranges: Map<string, ChangeRange | null>;
  members: Map<string, Omit<RangeMembers, "marks"> | null>;
  present: Repository;
  memberCalls: string[];
  reasons: Map<string, string>;
  opened: string[];
  removed: string[];
  rangeCalls: string[];
  authorName: string;
  edit(name: string, text: string | null): void;
  settle(): Promise<void>;
};

export function fakeViews(
  initial: Record<string, string> = {},
  options: {
    delayRanges?: boolean;
    listError?: string;
    writeError?: string;
    refused?: string[];
  } = {},
): FakeViews {
  const files = new Map(Object.entries(initial));
  const listeners = new Set<() => void>();
  const copied: string[] = [];
  const pending: string[] = [];
  const scansByCommit = new Map<string, Repository | DocScan[] | null>();
  const ranges = new Map<string, ChangeRange | null>();
  const members = new Map<string, Omit<RangeMembers, "marks"> | null>();
  const reasons = new Map<string, string>();
  const opened: string[] = [];
  const waiting: (() => void)[] = [];
  const scansAt = (commit: string): ReadOutcome<Repository> => {
    const found = scansByCommit.get(commit);

    return found === undefined || found === null
      ? { ok: false, reason: reasons.get(commit) ?? "no scans seeded" }
      : { ok: true, value: asRepository(found) };
  };
  const fake: FakeViews = {
    files,
    copied,
    pending,
    renames: [],
    renamed: [],
    scansByCommit,
    ranges,
    members,
    present: EmptyRepository.empty,
    memberCalls: [],
    reasons,
    opened,
    removed: [],
    rangeCalls: [],
    authorName: "Me",
    async author() {
      return fake.authorName;
    },
    async list() {
      if (options.listError !== undefined) {
        throw new Error(options.listError);
      }

      return {
        views: [...files].map(([name, text]) => ({ name, text })),
        refused: options.refused ?? [],
      };
    },
    async save(name, view) {
      if (options.writeError !== undefined) {
        throw new Error(options.writeError);
      }

      if (!ViewName.isValid(name)) {
        throw new Error(`${name} is not a valid view name`);
      }

      const text = `${JSON.stringify(View.of(view).document(), null, 2)}\n`;

      files.set(name, text);

      return text;
    },
    async rename(from, to) {
      const text = files.get(from);

      if (!ViewName.isValid(from) || !ViewName.isValid(to)) {
        throw new Error("not a valid view name");
      }

      if (text === undefined) {
        throw new Error(`no such view: ${from}`);
      }

      if (files.has(to)) {
        throw new Error(`view already exists: ${to}`);
      }

      files.delete(from);
      files.set(to, text);
      fake.renamed.push({ from, to });
    },
    async remove(name) {
      if (!files.has(name)) {
        throw new Error(`no such view: ${name}`);
      }

      files.delete(name);
      fake.removed.push(name);

      for (const run of listeners) {
        run();
      }
    },
    async changeRange(base, head) {
      fake.rangeCalls.push(`${base}..${head}`);

      if (options.delayRanges) {
        await new Promise<void>((resolve) => waiting.push(resolve));
      }

      return ranges.get(`${base}..${head}`) ?? null;
    },
    async recent() {
      return opened.slice(0, 5);
    },
    async recordOpened(name) {
      const at = opened.indexOf(name);

      if (at >= 0) {
        opened.splice(at, 1);
      }

      opened.unshift(name);
    },
    async link(name) {
      if (!ViewName.isValid(name)) {
        throw new Error(`${name} is not a valid view name`);
      }

      return `recognizer://open?repo=%2Frepo&view=${name}`;
    },
    async takePendingView() {
      return pending.splice(0, 1)[0] ?? null;
    },
    async renamesSince() {
      return fake.renames;
    },
    async staleness(text, renames) {
      const parsed = parseViewFile(text);

      if (!parsed.ok) {
        throw new Error(`text is not a view: ${parsed.reason}`);
      }

      const { view } = parsed;
      const read = view.commit === null ? null : scansAt(view.commit);

      return viewStaleness({
        view,
        now: fake.present,
        before: read?.ok ? read.value : null,
        renames,
        reason: read !== null && !read.ok ? read.reason : null,
      });
    },
    async rangeMembers(base, head) {
      fake.memberCalls.push(`${base}..${head}`);

      const range = `${base}..${head}`;
      const found = members.get(range);

      if (found === undefined || found === null) {
        return { ok: false, reason: reasons.get(range) ?? "no members seeded" };
      }

      const baseScans = asRepository(found.baseScans);
      const headScans = asRepository(found.headScans);
      const marked = await fake.marksOf(base, head);

      return {
        ok: true,
        value: {
          ...found,
          baseScans,
          headScans,
          marks: MemberMarks.of({
            marked: marked.ok ? marked.value.files : [],
            base: baseScans,
            head: headScans,
            files: found.files.map((file) => ({
              path: file.path,
              basePath: file.base_path,
              baseText: file.base_text,
              headText: file.head_text,
            })),
          }).byFile(),
        },
      };
    },
    async marksOf(base, head) {
      const found = ranges.get(`${base}..${head}`);

      if (found === undefined || found === null) {
        return { ok: false, reason: "the change could not be read" };
      }

      const at = async (commit: string | null) => {
        const seeded = commit === null ? null : scansByCommit.get(commit);

        return seeded === undefined || seeded === null
          ? null
          : asRepository(seeded);
      };
      const headScans = (await at(found.headCommit)) ?? fake.present;
      const baseScans = await at(found.baseCommit);
      const files = found.changes.filter((change) =>
        ["A", "M", "D", "T", "R"].includes(change.status),
      ) as {
        status: "A" | "M" | "D" | "T" | "R";
        path: string;
        from?: string;
      }[];

      return { ok: true, value: MarkedChanges.of(files, headScans, baseScans) };
    },
    async drawn(base, head) {
      const found = ranges.get(`${base}..${head}`);
      const marked = await fake.marksOf(base, head);

      if (found === undefined || found === null || !marked.ok) {
        return marked.ok
          ? { ok: false, reason: "the change could not be read" }
          : marked;
      }

      const at = (commit: string | null) =>
        commit === null
          ? null
          : commit === fake.present.currentCommit()
            ? { ok: true as const, value: fake.present }
            : scansAt(commit);
      const headRead = at(found.headCommit);
      const baseRead = at(found.baseCommit);
      const headScans = headRead?.ok ? headRead.value : fake.present;
      const baseScans = baseRead?.ok ? baseRead.value : null;
      const drawn = ScanUnion.of(
        headScans,
        baseScans,
        marked.value.files
          .filter((one) => one.mark === "removed" && one.box === "base")
          .map((one) => one.id),
      ).repository();

      return {
        ok: true,
        value: {
          ...marked.value,
          drawn,
          ...(headRead?.ok === false
            ? { headUnreadable: headRead.reason }
            : {}),
          ...(baseRead?.ok === false
            ? { baseUnreadable: baseRead.reason }
            : {}),
        },
      };
    },
    async classificationOf(marked, changes: RangeChange[]) {
      return ChangeClassification.ofOpened(
        changes.filter((change) =>
          ["A", "M", "D", "T", "R"].includes(change.status),
        ) as {
          status: "A" | "M" | "D" | "T" | "R";
          path: string;
          from?: string;
        }[],
        marked,
      );
    },
    async copy(text) {
      copied.push(text);
    },
    onChanged(run) {
      listeners.add(run);

      return () => listeners.delete(run);
    },
    edit(name, text) {
      if (text === null) {
        files.delete(name);
      } else {
        files.set(name, text);
      }

      for (const run of listeners) {
        run();
      }
    },
    async settle() {
      for (const release of waiting.splice(0)) {
        release();
      }

      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };

  return fake;
}
