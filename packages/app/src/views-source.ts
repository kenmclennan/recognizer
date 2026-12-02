import {
  Repository,
  RepositoryWire,
  type RepositoryWireFields,
  type ViewFields,
  type ViewStaleness,
} from "@recognizer/core";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Classification } from "./commits-panel-model";
import type { MarkedFile, MemberMarkKind } from "./head-drawn";
import type { StructureScan } from "./scan-report";
import { coreReply } from "./scan-source";
import type { ChangeRange, ViewListing, ViewsPort } from "./views-port";

type Invoke = <T>(
  command: string,
  args?: Record<string, unknown>,
) => Promise<T>;

type ScanTexts = StructureScan[];

type Failed = { ok: false; reason: string };

type MembersReply =
  | {
      ok: true;
      baseScans: ScanTexts;
      headScans: ScanTexts;
      files: {
        path: string;
        basePath: string;
        baseText: string | null;
        headText: string | null;
      }[];
      marks: [string, [string, MemberMarkKind][] | null][];
    }
  | Failed;

type DrawnReply =
  | {
      ok: true;
      files: MarkedFile[];
      unmatched: number;
      drawn: RepositoryWireFields;
      headUnreadable?: string;
      baseUnreadable?: string;
    }
  | Failed;

function repositoryOf(scans: ScanTexts) {
  return Repository.join(
    scans.map(({ repository }) => new RepositoryWire(repository).repository()),
  );
}

function wireView(view: ViewFields): ViewFields {
  if (view.change === undefined) {
    return view;
  }

  const { base, head, name } = view.change;

  return {
    ...view,
    change: { base, head, ...(name === undefined ? {} : { name }) },
  };
}

export function createViewsSource(call: Invoke = invoke as Invoke): ViewsPort {
  const ask = async <T>(op: string, args: Record<string, unknown> = {}) =>
    coreReply<T>(await call("core_call", { op, args }));

  return {
    remove: async (name) => {
      await ask<null>("view.remove", { name });
    },
    changeRange: (base, head) =>
      ask<ChangeRange | null>("view.range", { base, head }),
    recent: () => call<string[]>("read_recent_views"),
    recordOpened: (name) => call<void>("record_recent_view", { name }),
    list: () => ask<ViewListing>("view.list"),
    save: async (name, view) =>
      (await ask<{ text: string }>("view.save", { name, view: wireView(view) }))
        .text,
    rename: async (from, to) => {
      await ask<null>("view.rename", { from, to });
    },
    link: (name) => call<string>("view_link", { name }),
    takePendingView: () => call<string | null>("take_pending_view"),
    renamesSince: (commit) =>
      ask<{ from: string; to: string }[]>("view.renames", { commit }),
    staleness: (text, renames) =>
      ask<ViewStaleness>("view.staleness", { text, renames }),
    async rangeMembers(base, head) {
      const reply = await ask<MembersReply>("view.members", { base, head });

      return reply.ok
        ? {
            ok: true,
            value: {
              baseScans: repositoryOf(reply.baseScans),
              headScans: repositoryOf(reply.headScans),
              marks: new Map(
                reply.marks.map(([id, byName]) => [
                  id,
                  byName === null ? null : new Map(byName),
                ]),
              ),
              files: reply.files.map((file) => ({
                path: file.path,
                base_path: file.basePath,
                base_text: file.baseText,
                head_text: file.headText,
              })),
            },
          }
        : { ok: false, reason: reply.reason };
    },
    async drawn(base, head) {
      const reply = await ask<DrawnReply>("view.drawn", { base, head });

      if (!reply.ok) {
        return { ok: false, reason: reply.reason };
      }

      const { files, unmatched, drawn, headUnreadable, baseUnreadable } = reply;

      return {
        ok: true,
        value: {
          files,
          unmatched,
          drawn: new RepositoryWire(drawn).repository(),
          ...(headUnreadable === undefined ? {} : { headUnreadable }),
          ...(baseUnreadable === undefined ? {} : { baseUnreadable }),
        },
      };
    },
    classificationOf: (marked, changes) =>
      ask<Classification>("view.classify", { marked, changes }),
    copy: (text) => navigator.clipboard.writeText(text),
    author: () => ask<string>("view.author"),
    onChanged(run) {
      void call<void>("watch_views");

      const pending = listen("views-changed", () => run());

      return () => void pending.then((stop) => stop());
    },
  };
}

export const viewsSource: ViewsPort = createViewsSource();
