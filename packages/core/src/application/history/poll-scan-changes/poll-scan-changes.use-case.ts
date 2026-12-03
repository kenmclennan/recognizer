import {
  ScanBaseline,
  type ScanChanges,
  type ScanFacts,
} from "../../../domain/history/scan-baseline.entity.js";
import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { WorkTree } from "../../../domain/history/work-tree.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import {
  BASELINE_LISTING,
  type RepositoryFiles,
} from "../../../domain/shared/repository-files.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type {
  PollScanChanges,
  ScanChangesPoll,
} from "./poll-scan-changes.port.js";

export interface PollScanChangesPorts {
  readonly git: Git;
  readonly files: RepositoryFiles;
  readonly workTree: WorkTree;
  readonly limiter: LimiterService;
}

export class PollScanChangesUseCase implements PollScanChanges {
  constructor(
    private readonly ports: PollScanChangesPorts,
    private readonly windows: ScanWindowRepository<RepositoryRoot>,
  ) {}

  async execute(root: RepositoryRoot): Promise<ScanChangesPoll> {
    const baseline = this.windows.get(root).baseline;

    if (baseline === null) {
      return { changed: false };
    }

    const found = await this.compare(baseline, root);
    const current = this.windows.find(root);

    if (
      !current.held ||
      current.window.baseline !== baseline ||
      ScanBaseline.sameChanges(current.window.published, found)
    ) {
      return { changed: false };
    }

    this.windows.put(root, current.window.publishing(found));

    return { changed: true, changes: found };
  }

  private async compare(
    baseline: ScanBaseline,
    root: RepositoryRoot,
  ): Promise<ScanChanges> {
    return baseline.compare(await this.gather(baseline, root));
  }

  private async presentAmong(
    root: RepositoryRoot,
    paths: readonly string[],
  ): Promise<Set<string>> {
    const present = new Set<string>();

    await Promise.all(
      paths.map((path) =>
        this.ports.limiter.run(async () => {
          if (await this.ports.workTree.exists(root, path)) {
            present.add(path);
          }
        }),
      ),
    );

    return present;
  }

  private async listing(
    baseline: ScanBaseline,
    root: RepositoryRoot,
  ): Promise<string[]> {
    const listed = this.ports.files.list(root, BASELINE_LISTING);
    const found =
      listed.from === "git"
        ? listed.paths
        : await this.ports.limiter.run(() =>
            this.ports.workTree.walk(root, "", async (directory) => {
              const present = await this.presentAmong(
                root,
                baseline.markersAlong([`${directory}/x`]),
              );

              return baseline.descends(directory, present);
            }),
          );

    return [...new Set(found)].sort();
  }

  private async differs(
    baseline: ScanBaseline,
    root: RepositoryRoot,
    path: string,
    recorded: string,
  ): Promise<boolean> {
    const stamp = await this.ports.workTree.stamp(root, path);

    if (stamp === null) {
      return false;
    }

    const key = `${stamp.modified}:${stamp.length}`;

    if (baseline.isVerified(path, key)) {
      return false;
    }

    const hash = await this.ports.workTree.hash(root, path);

    if (hash === null) {
      return false;
    }

    if (hash === recorded) {
      baseline.verify(path, key);

      return false;
    }

    return true;
  }

  private async gather(
    baseline: ScanBaseline,
    root: RepositoryRoot,
  ): Promise<ScanFacts> {
    const missing = new Set<string>();
    const modified = new Set<string>();

    await Promise.all(
      [...baseline.hashes].map(([path, recorded]) =>
        this.ports.limiter.run(async () => {
          if (!(await this.ports.workTree.isFile(root, path))) {
            missing.add(path);
          } else if (await this.differs(baseline, root, path, recorded)) {
            modified.add(path);
          }
        }),
      ),
    );

    const paths = await this.listing(baseline, root);
    const present = await this.presentAmong(root, baseline.markersAlong(paths));
    const appearing = new Set<string>();

    await Promise.all(
      baseline.absentPaths().map((path) =>
        this.ports.limiter.run(async () => {
          if (await this.ports.workTree.isFile(root, path)) {
            appearing.add(path);
          }
        }),
      ),
    );

    return {
      missing,
      modified,
      listing: paths,
      present,
      appearing,
      head: {
        branch: this.ports.git.branch(root),
        commit: this.ports.git.commit(root),
      },
    };
  }
}
