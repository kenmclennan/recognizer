import {
  Repository,
  repositoryToWire,
  ScanUnion,
  viewStaleness,
} from "@recognizer/core";
import { parseViewFile } from "../../cli/src/adapters/filesystem/view-translator";
import {
  type BranchesReply,
  type ChangeDetailReply,
  type HistoryReply,
  NO_CHANGE_DETAIL,
  nullFacts,
  type PullRequestsReply,
  type RefFacts,
} from "../src/commits-port";
import type { ChangeRange } from "../src/views-port";
import type { Answer } from "./look-draw";
import { repositoryOfDocuments } from "./scan-documents";
import { ChangeClassification, MarkedChanges } from "./unit/views-fake";

export type ChangeWorld = {
  files: Map<string, string>;
  ranges: Map<string, ChangeRange | null>;
  documents: Map<string, unknown[]>;
  reasons: Map<string, string>;
  pending: string[];
  opened: string[];
  removed: string[];
  history: HistoryReply;
  branches: BranchesReply;
  pullRequests: PullRequestsReply;
  facts: Map<string, RefFacts>;
  details: Map<string, ChangeDetailReply>;
  detailCalls: string[];
  present: Repository;
  renames: { from: string; to: string }[];
  renamed: { from: string; to: string }[];
  refused: string[];
  listError?: string;
  writeError?: string;
  edit(name: string, text: string | null): void;
};

type ChangeStatus = "A" | "M" | "D" | "T" | "R";

const COUNTED = ["A", "M", "D", "T", "R"];

const repositoryOf = (documents: unknown[]) =>
  repositoryOfDocuments(
    documents.map((document) => ({ language: "python", document })),
  );

function emit(event: string) {
  if (typeof window === "undefined") {
    return;
  }

  const bridge = (
    window as unknown as {
      __lookBridge?: {
        callbacks: Map<number, (event: unknown) => void>;
        listening: Map<string, number[]>;
      };
    }
  ).__lookBridge;

  for (const id of bridge?.listening.get(event) ?? []) {
    bridge?.callbacks.get(id)?.({ event, id, payload: null });
  }
}

export function changeWorld(given: Partial<ChangeWorld>): ChangeWorld {
  const world: ChangeWorld = {
    files: new Map(),
    ranges: new Map(),
    documents: new Map(),
    reasons: new Map(),
    pending: [],
    opened: [],
    removed: [],
    history: { branch: null, rows: [], skipped: 0 },
    branches: { defaultRef: null, total: 0, rows: [], skipped: 0 },
    pullRequests: { status: "ok", detail: "", rows: [], skipped: 0 },
    facts: new Map(),
    details: new Map(),
    detailCalls: [],
    present: undefined as unknown as Repository,
    renames: [],
    renamed: [],
    refused: [],
    edit(name, text) {
      if (text === null) {
        world.files.delete(name);
      } else {
        world.files.set(name, text);
      }

      emit("views-changed");
    },
    ...given,
  };

  return world;
}

export function changeAnswers(world: ChangeWorld, pages: Answer): Answer {
  const at = (commit: string | null) => {
    const found = commit === null ? undefined : world.documents.get(commit);

    return found === undefined ? null : repositoryOf(found);
  };

  type Read = { ok: true; value: Repository } | { ok: false; reason?: string };

  const scansAt = (commit: string): Read => {
    const found = world.documents.get(commit);

    return found === undefined
      ? { ok: false, reason: world.reasons.get(commit) }
      : {
          ok: true,
          value: Repository.join(
            found.map((document) =>
              repositoryOfDocuments([{ language: "python", document }]),
            ),
          ),
        };
  };

  const drawnAt = (commit: string): Read =>
    commit === world.present.currentCommit()
      ? { ok: true, value: world.present }
      : scansAt(commit);

  const stalenessOf = (
    text: string,
    renames: { from: string; to: string }[],
  ) => {
    const parsed = parseViewFile(text);

    if (!parsed.ok) {
      return { error: `text is not a view: ${parsed.reason}` };
    }

    const { view } = parsed;
    const read = view.commit === null ? null : scansAt(view.commit);

    return {
      ok: viewStaleness({
        view,
        now: world.present,
        before: read?.ok ? read.value : null,
        renames,
        reason: read !== null && !read.ok ? (read.reason ?? null) : null,
      }),
    };
  };

  const marksOf = (base: string, head: string) => {
    const found = world.ranges.get(`${base}..${head}`);

    if (found === undefined || found === null) {
      return { ok: false as const, reason: "the change could not be read" };
    }

    const files = found.changes.filter((change) =>
      COUNTED.includes(change.status),
    ) as { status: ChangeStatus; path: string; from?: string }[];

    return {
      ok: true as const,
      ...MarkedChanges.of(
        files,
        at(found.headCommit) ?? world.present,
        at(found.baseCommit),
      ),
    };
  };

  return (command, args) => {
    switch (command) {
      case "read_recent_views":
        return world.opened.slice(0, 5);
      case "record_recent_view": {
        const name = String(args.name);

        world.opened = [name, ...world.opened.filter((one) => one !== name)];

        return null;
      }
      case "take_pending_view":
        return world.pending.splice(0, 1)[0] ?? null;
      case "view_link":
        return `recognizer://open?repo=%2Frepo&view=${String(args.name)}`;
      case "watch_views":
      case "watch_git":
      case "unwatch_git":
        return null;
      case "core_call":
        break;
      default:
        return pages(command, args);
    }

    const request = (args.args ?? {}) as Record<string, string>;

    switch (args.op) {
      case "view.list":
        if (world.listError !== undefined) {
          return { error: world.listError };
        }

        return {
          ok: {
            views: [...world.files].map(([name, text]) => ({ name, text })),
            refused: world.refused,
          },
        };
      case "view.save": {
        if (world.writeError !== undefined) {
          return { error: world.writeError };
        }

        const saved = pages(command, args) as { ok: { text: string } };

        world.files.set(String(request.name), saved.ok.text);

        return saved;
      }
      case "view.rename": {
        const from = String(request.from);
        const to = String(request.to);
        const text = world.files.get(from);

        if (text === undefined) {
          return { error: `no such view: ${from}` };
        }

        if (world.files.has(to)) {
          return { error: `view already exists: ${to}` };
        }

        world.files.delete(from);
        world.files.set(to, text);
        world.renamed.push({ from, to });
        emit("views-changed");

        return { ok: null };
      }
      case "view.remove":
        world.files.delete(String(request.name));
        world.removed.push(String(request.name));
        emit("views-changed");

        return { ok: null };
      case "view.author":
        return { ok: "Me" };
      case "view.renames":
        return { ok: world.renames };
      case "view.range":
        return {
          ok: world.ranges.get(`${request.base}..${request.head}`) ?? null,
        };
      case "view.staleness":
        return stalenessOf(
          String(request.text),
          request.renames as unknown as { from: string; to: string }[],
        );
      case "view.drawn": {
        const reply = marksOf(request.base as string, request.head as string);

        if (!reply.ok) {
          return {
            ok: {
              ok: false,
              reason:
                world.reasons.get(`${request.base}..${request.head}`) ??
                reply.reason,
            },
          };
        }

        const range = world.ranges.get(
          `${request.base}..${request.head}`,
        ) as ChangeRange;
        const head = drawnAt(range.headCommit as string);
        const base = drawnAt(range.baseCommit as string);
        const drawn = ScanUnion.of(
          head.ok ? head.value : world.present,
          base.ok ? base.value : null,
          reply.files
            .filter((one) => one.mark === "removed" && one.box === "base")
            .map((one) => one.id),
        ).repository();

        return {
          ok: {
            ...reply,
            drawn: repositoryToWire(drawn),
            ...(!head.ok && head.reason !== undefined
              ? { headUnreadable: head.reason }
              : {}),
            ...(!base.ok && base.reason !== undefined
              ? { baseUnreadable: base.reason }
              : {}),
          },
        };
      }
      case "view.classify":
        return {
          ok: ChangeClassification.ofOpened(
            (
              request.changes as unknown as {
                status: string;
                path: string;
                from?: string;
              }[]
            ).filter((change) => COUNTED.includes(change.status)) as {
              status: ChangeStatus;
              path: string;
              from?: string;
            }[],
            request.marked as never,
          ),
        };
      case "history.list":
        return { ok: world.history };
      case "history.branches":
        return { ok: world.branches };
      case "history.pulls":
        return { ok: world.pullRequests };
      case "history.facts":
        return {
          ok: (request.refs as unknown as string[]).map(
            (ref) => world.facts.get(ref) ?? nullFacts(ref),
          ),
        };
      case "history.detail": {
        const key = `${request.kind}:${request.reference}`;

        world.detailCalls.push(key);

        return { ok: world.details.get(key) ?? NO_CHANGE_DETAIL };
      }
      default:
        return pages(command, args);
    }
  };
}
