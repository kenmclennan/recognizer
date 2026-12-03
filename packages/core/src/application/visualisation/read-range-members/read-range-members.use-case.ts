import { MemberMarks } from "../../../domain/history/member-marks.value-object.js";
import { CommitFile } from "../../../domain/shared/commit-file.value-object.js";
import { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { GitRef } from "../../../domain/shared/git-ref.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { Failed } from "../../../domain/visualisation/historical-scan.repository.js";
import { ScanFailure } from "../../../domain/visualisation/scan-failure.value-object.js";
import type { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type {
  MemberFileTexts,
  RangeMembers,
  ReadRangeMembers,
  ReadRangeMembersPorts,
} from "./read-range-members.port.js";

export class ReadRangeMembersUseCase implements ReadRangeMembers {
  static readonly FILE_LIMIT = 200;

  constructor(private readonly ports: ReadRangeMembersPorts) {}

  execute(root: RepositoryRoot, range: ViewRange): Promise<RangeMembers> {
    const baseCommit = this.resolved(root, range.base);

    if (!(baseCommit instanceof CommitId)) {
      return Promise.resolve(baseCommit);
    }

    const headCommit = this.resolved(root, range.head);

    if (!(headCommit instanceof CommitId)) {
      return Promise.resolve(headCommit);
    }

    return this.ports.comparisons.once(
      `${root.value}\0${baseCommit.value}\0${headCommit.value}\0members`,
      () => this.membersIn(root, baseCommit, headCommit),
    );
  }

  private resolved(root: RepositoryRoot, ref: GitRef): CommitId | Failed {
    const commit = this.ports.git.resolveRef(root, ref.value);
    const id = commit === null ? null : CommitId.parse(commit);

    return id ?? ScanFailure.notACommit(ref.value);
  }

  private async membersIn(
    root: RepositoryRoot,
    base: CommitId,
    head: CommitId,
  ): Promise<RangeMembers> {
    const entries = this.ports.git.nameStatus(root, base.value, head.value);

    if (entries === null) {
      return {
        ok: false,
        reason: `git could not diff ${base.value}...${head.value}`,
      };
    }

    const pairs = entries
      .filter((entry) => entry.status === "M" || entry.status === "R")
      .map((entry) => ({
        basePath: entry.from ?? entry.path,
        path: entry.path,
      }));

    if (pairs.length === 0) {
      return { ok: false, reason: "no modified files in this range" };
    }

    if (pairs.length > ReadRangeMembersUseCase.FILE_LIMIT) {
      return {
        ok: false,
        reason: `${pairs.length} modified files, over the limit of ${ReadRangeMembersUseCase.FILE_LIMIT}`,
      };
    }

    const baseScans = await this.ports.scans.scansAt(
      root,
      base,
      pairs.map((pair) => pair.basePath),
    );

    if (!baseScans.ok) {
      return baseScans;
    }

    const headScans = await this.ports.scans.scansAt(
      root,
      head,
      pairs.map((pair) => pair.path),
    );

    if (!headScans.ok) {
      return headScans;
    }

    const files: MemberFileTexts[] = [];

    for (const { basePath, path } of pairs) {
      files.push({
        path,
        basePath,
        baseText: await this.ports.git.showText(
          root,
          CommitFile.of(base, basePath),
          MemberMarks.TEXT_LIMIT,
        ),
        headText: await this.ports.git.showText(
          root,
          CommitFile.of(head, path),
          MemberMarks.TEXT_LIMIT,
        ),
      });
    }

    return {
      ok: true,
      baseScans: baseScans.scans,
      headScans: headScans.scans,
      files,
    };
  }
}
