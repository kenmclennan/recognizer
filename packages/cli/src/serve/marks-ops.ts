import {
  ChangeClassification,
  type ChangeRange,
  type CommitId,
  type FileChange,
  GitRef,
  type HistoricalPorts,
  MarkedChanges,
  type MarkedFile,
  type MemberMarkKind,
  MemberMarks,
  ReadChangeRangeUseCase,
  ReadRangeMembersUseCase,
  ReadScansAtCommitUseCase,
  type Repository,
  RepositoryRoot,
  type ScanDocumentRepository,
  ViewRange,
} from "@recognizer/core";
import { ArgsError } from "./wire.js";

export type MarksAnswer =
  | { ok: true; files: MarkedFile[]; unmatched: number }
  | { ok: false; reason: string };

export type MemberMarksWire = [string, [string, MemberMarkKind][] | null][];

const FILE_STATUSES = new Set(["A", "M", "D", "T", "R"]);

function fileChangesOf(
  changes: readonly { status: string; path: string; from?: string }[],
): FileChange[] {
  return changes
    .filter((change) => FILE_STATUSES.has(change.status))
    .map((change) => ({
      status: change.status as FileChange["status"],
      path: change.path,
      ...(change.from === undefined ? {} : { from: change.from }),
    }));
}

async function scansOf(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  id: CommitId | null,
): Promise<Repository | null> {
  if (id === null) {
    return null;
  }

  const read = await new ReadScansAtCommitUseCase(ports).execute(
    RepositoryRoot.of(root),
    id,
  );

  return read.ok ? documents.repositoryOf(read.scans) : null;
}

export async function rangeMarks(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  range: ChangeRange,
  present: Repository,
): Promise<MarksAnswer> {
  const headScans =
    (await scansOf(documents, ports, root, range.headCommit)) ?? present;
  const baseScans = await scansOf(documents, ports, root, range.baseCommit);
  const found = MarkedChanges.of(
    fileChangesOf(range.changes),
    headScans,
    baseScans,
  );

  return { ok: true, files: found.files, unmatched: found.unmatched };
}

export async function viewMarks(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  base: string,
  head: string,
  present: Repository,
): Promise<MarksAnswer> {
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

  return rangeMarks(documents, ports, root, range, present);
}

export async function viewMembers(
  documents: ScanDocumentRepository,
  ports: HistoricalPorts,
  root: string,
  base: string,
  head: string,
  present: Repository,
): Promise<{ marks: MemberMarksWire }> {
  const range = ViewRange.between(GitRef.parse(base), GitRef.parse(head));

  if (range === null) {
    return { marks: [] };
  }

  const members = await new ReadRangeMembersUseCase(ports).execute(
    RepositoryRoot.of(root),
    range,
  );
  const marked = await viewMarks(documents, ports, root, base, head, present);

  if (!members.ok || !marked.ok) {
    return { marks: [] };
  }

  const baseScans = documents.repositoryOf(members.baseScans);
  const headScans = documents.repositoryOf(members.headScans);
  const marks = MemberMarks.of({
    marked: marked.files,
    base: baseScans,
    head: headScans,
    files: members.files,
  }).byFile();

  return {
    marks: [...marks].map(([id, byName]) => [
      id,
      byName === null ? null : [...byName],
    ]),
  };
}

export function classifyOpenedOp(
  args: Record<string, unknown>,
): ChangeClassification {
  const { marked, changes } = args;

  if (!Array.isArray(marked) || !Array.isArray(changes)) {
    throw new ArgsError(["marked and changes must be lists"]);
  }

  return ChangeClassification.ofOpened(
    fileChangesOf(changes as { status: string; path: string }[]),
    marked as MarkedFile[],
  );
}
