import {
  CommitId,
  GitRef,
  type HistoricalPorts,
  type MarkedFile,
  ReadChangeRangeUseCase,
  ReadScansAtCommitUseCase,
  type Rename,
  Repository,
  RepositoryRoot,
  RepositoryWire,
  type ScanDocumentRepository,
  ScanFailure,
  ScanUnion,
  type StructureScan,
  ViewRange,
  type ViewStaleness,
} from "@recognizer/core";
import { parseViewFile } from "../adapters/filesystem/view-translator.js";
import { rangeMarks } from "./marks-ops.js";
import { ArgsError } from "./wire.js";

type ScansRead =
  | { ok: true; value: Repository }
  | { ok: false; reason: string };

export type DrawnAnswer =
  | {
      ok: true;
      files: MarkedFile[];
      unmatched: number;
      drawn: RepositoryWire;
      headUnreadable?: string;
      baseUnreadable?: string;
    }
  | { ok: false; reason: string };

async function readScans(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  commit: string,
): Promise<ScansRead> {
  const id = CommitId.parse(commit);
  const reply = documents.typedHistorical(
    id === null
      ? ScanFailure.notACommit(commit)
      : await new ReadScansAtCommitUseCase(ports).execute(
          RepositoryRoot.of(root),
          id,
        ),
  );

  if (!reply.ok) {
    return { ok: false, reason: reply.reason };
  }

  const scans = reply.scans as StructureScan[];

  return {
    ok: true,
    value: Repository.join(
      scans.map(({ repository }) =>
        new RepositoryWire(repository).repository(),
      ),
    ),
  };
}

function settled(read: Promise<ScansRead>): Promise<ScansRead | null> {
  return read.catch(() => null);
}

function unreadable(read: ScansRead | null): string | undefined {
  if (read === null) {
    return "the scan could not be read";
  }

  return read.ok ? undefined : read.reason;
}

function renamesOf(value: unknown): Rename[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        typeof entry.from === "string" &&
        typeof entry.to === "string",
    )
  ) {
    throw new ArgsError(["renames must be a list of { from, to } strings"]);
  }

  return value.map(({ from, to }) => ({ from, to }));
}

export async function viewStalenessOp(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  args: { text: string; renames: unknown },
  present: Repository,
): Promise<ViewStaleness> {
  const parsed = parseViewFile(args.text);

  if (!parsed.ok) {
    throw new ArgsError([`text is not a view: ${parsed.reason}`]);
  }

  const renames = renamesOf(args.renames);
  const { view } = parsed;
  const read =
    view.commit === null
      ? null
      : await settled(readScans(documents, ports, root, view.commit));

  return view.staleness({
    now: present,
    before: read?.ok ? read.value : null,
    renames,
    reason: read !== null && !read.ok ? read.reason : null,
  });
}

export async function viewDrawn(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  base: string,
  head: string,
  present: Repository,
): Promise<DrawnAnswer> {
  const asked = ViewRange.between(GitRef.parse(base), GitRef.parse(head));
  const range =
    asked === null
      ? null
      : new ReadChangeRangeUseCase(ports.git).execute(
          RepositoryRoot.of(root),
          asked,
        );

  if (range === null) {
    return { ok: false, reason: "the change could not be read" };
  }

  if (range.headCommit === null || range.baseCommit === null) {
    return { ok: false, reason: "the change names a ref git does not know" };
  }

  const at = (commit: string): Promise<ScansRead | null> =>
    commit === present.currentCommit()
      ? Promise.resolve({ ok: true, value: present })
      : settled(readScans(documents, ports, root, commit));
  const [headRead, baseRead, marked] = await Promise.all([
    at(range.headCommit.value),
    at(range.baseCommit.value),
    rangeMarks(documents, ports, root, range, present),
  ]);

  if (!marked.ok) {
    return marked;
  }

  const headScans = headRead?.ok ? headRead.value : present;
  const baseScans = baseRead?.ok ? baseRead.value : null;
  const headUnreadable = unreadable(headRead);
  const baseUnreadable = unreadable(baseRead);
  const drawn = ScanUnion.of(
    headScans,
    baseScans,
    marked.files
      .filter((one) => one.mark === "removed" && one.box === "base")
      .map((one) => one.id),
  ).repository();

  return {
    ok: true,
    files: marked.files,
    unmatched: marked.unmatched,
    drawn: RepositoryWire.of(drawn),
    ...(headUnreadable === undefined ? {} : { headUnreadable }),
    ...(baseUnreadable === undefined ? {} : { baseUnreadable }),
  };
}
