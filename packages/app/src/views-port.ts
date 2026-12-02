import type {
  Rename,
  Repository,
  ViewFields,
  ViewStaleness,
} from "@recognizer/core";
import type { Classification } from "./commits-panel-model";
import type { MarkedFile, MemberMarkKind } from "./head-drawn";

export type ViewListing = {
  views: { name: string; text: string }[];
  refused: string[];
};

export type RangeChange = { status: string; path: string; from?: string };

export type ChangeRange = {
  baseCommit: string | null;
  headCommit: string | null;
  merged: boolean;
  changes: RangeChange[];
};

export type DrawnChange = {
  files: MarkedFile[];
  unmatched: number;
  drawn: Repository;
  headUnreadable?: string;
  baseUnreadable?: string;
};

export type RangeMembers = {
  baseScans: Repository;
  headScans: Repository;
  marks: Map<string, Map<string, MemberMarkKind> | null>;
  files: {
    path: string;
    base_path?: string;
    base_text: string | null;
    head_text: string | null;
  }[];
};

export type ReadOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

export type ViewsPort = {
  remove(name: string): Promise<void>;
  changeRange(base: string, head: string): Promise<ChangeRange | null>;
  recent(): Promise<string[]>;
  recordOpened(name: string): Promise<void>;
  list(): Promise<ViewListing>;
  save(name: string, view: ViewFields): Promise<string>;
  rename(from: string, to: string): Promise<void>;
  link(name: string): Promise<string>;
  renamesSince(commit: string): Promise<{ from: string; to: string }[]>;
  staleness(text: string, renames: Rename[]): Promise<ViewStaleness>;
  rangeMembers(base: string, head: string): Promise<ReadOutcome<RangeMembers>>;
  drawn(base: string, head: string): Promise<ReadOutcome<DrawnChange>>;
  classificationOf(
    marked: MarkedFile[],
    changes: RangeChange[],
  ): Promise<Classification>;
  takePendingView(): Promise<string | null>;
  copy(text: string): Promise<void>;
  onChanged(run: () => void): () => void;
  author(): Promise<string>;
};

export const inertViews: ViewsPort = {
  remove: async () => {},
  changeRange: async () => null,
  recent: async () => [],
  recordOpened: async () => {},
  list: async () => ({ views: [], refused: [] }),
  save: async () => "",
  rename: async () => {},
  link: async (name) => name,
  renamesSince: async () => [],
  staleness: async () => ({
    missing: [],
    changed: null,
    newlyRelevant: null,
    unavailable: "no repository is open",
    stale: true,
  }),
  rangeMembers: async () => ({ ok: false, reason: "no repository is open" }),
  drawn: async () => ({ ok: false, reason: "no repository is open" }),
  classificationOf: async (_, changes) => ({
    added: [],
    modified: [],
    renamed: [],
    removed: [],
    elsewhere: changes.map(({ path }) => path),
  }),
  takePendingView: async () => null,
  copy: async () => {},
  onChanged: () => () => {},
  author: async () => "Me",
};

export const DRAFT_VIEW = "(unsaved)";
