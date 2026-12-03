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

export class InertViews implements ViewsPort {
  async remove(): Promise<void> {}

  async changeRange(): Promise<ChangeRange | null> {
    return null;
  }

  async recent(): Promise<string[]> {
    return [];
  }

  async recordOpened(): Promise<void> {}

  async list(): Promise<ViewListing> {
    return { views: [], refused: [] };
  }

  async save(): Promise<string> {
    return "";
  }

  async rename(): Promise<void> {}

  async link(name: string): Promise<string> {
    return name;
  }

  async renamesSince(): Promise<{ from: string; to: string }[]> {
    return [];
  }

  async staleness(): Promise<ViewStaleness> {
    return {
      missing: [],
      changed: null,
      newlyRelevant: null,
      unavailable: "no repository is open",
      stale: true,
    };
  }

  async rangeMembers(): Promise<ReadOutcome<RangeMembers>> {
    return { ok: false, reason: "no repository is open" };
  }

  async drawn(): Promise<ReadOutcome<DrawnChange>> {
    return { ok: false, reason: "no repository is open" };
  }

  async classificationOf(
    _marked: MarkedFile[],
    changes: RangeChange[],
  ): Promise<Classification> {
    return {
      added: [],
      modified: [],
      renamed: [],
      removed: [],
      elsewhere: changes.map(({ path }) => path),
    };
  }

  async takePendingView(): Promise<string | null> {
    return null;
  }

  async copy(): Promise<void> {}

  onChanged(): () => void {
    return () => {};
  }

  async author(): Promise<string> {
    return "Me";
  }
}

export const DRAFT_VIEW = "(unsaved)";
