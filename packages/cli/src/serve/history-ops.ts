import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import {
  AdoptScanBaselineUseCase,
  BeginGitWatchUseCase,
  ClearScanOriginUseCase,
  EndGitWatchUseCase,
  LimiterService,
  ListBranchesUseCase,
  ListHistoryUseCase,
  ListPullRequestsUseCase,
  PollGitWatchUseCase,
  PollScanChangesUseCase,
  ReadChangeDetailUseCase,
  ReadRefFactsUseCase,
  ReadWorkingTreeUseCase,
  RepositoryRoot,
  type ScanCacheRepository,
  ScanFactsService,
  ScanOriginService,
  ScanWindowsService,
  SeedScanBaselineUseCase,
  TakeScanOriginUseCase,
  type WorkTree,
} from "@recognizer/core";
import { RecordedScansAdapter } from "../adapters/filesystem/recorded-scans-adapter.js";
import { RepositoryFilesAdapter } from "../adapters/filesystem/repository-files-adapter.js";
import { WorkTreeAdapter } from "../adapters/filesystem/work-tree-adapter.js";
import { ForgeAdapter } from "../adapters/git/forge-adapter.js";
import { GitAdapter } from "../adapters/git/git-adapter.js";
import type { Io } from "../cli.js";
import { text, textList } from "./wire.js";

const MAX_HISTORY_READS = 4;

export const HISTORY_OPS: ReadonlySet<string> = new Set([
  "history.list",
  "history.branches",
  "history.facts",
  "history.detail",
  "history.pulls",
  "changes.take",
  "changes.clear",
  "changes.adopt",
  "changes.poll",
  "changes.seed",
  "git.begin",
  "git.poll",
  "git.end",
  "changes.worktree",
]);

export class HistoryOps {
  private readonly windows = new ScanWindowsService();
  private readonly baselines = new ScanWindowsService();
  private readonly taken = new Map<string, string>();
  private readonly listHistory: ListHistoryUseCase;
  private readonly listBranches: ListBranchesUseCase;
  private readonly listPullRequests: ListPullRequestsUseCase;
  private readonly readRefFacts: ReadRefFactsUseCase;
  private readonly readChangeDetail: ReadChangeDetailUseCase;
  private readonly readWorkingTree: ReadWorkingTreeUseCase;
  private readonly takeScanOrigin: TakeScanOriginUseCase;
  private readonly clearWindow: ClearScanOriginUseCase;
  private readonly clearScanOrigin: ClearScanOriginUseCase;
  private readonly adoptScanBaseline: AdoptScanBaselineUseCase;
  private readonly pollScanChanges: PollScanChangesUseCase;
  private readonly seedScanBaseline: SeedScanBaselineUseCase;
  private readonly beginGitWatch: BeginGitWatchUseCase;
  private readonly pollGitWatch: PollGitWatchUseCase;
  private readonly endGitWatch: EndGitWatchUseCase;

  constructor(
    io: Io,
    adapters: { cache?: ScanCacheRepository; workTree?: WorkTree } = {},
  ) {
    const ports = {
      git: new GitAdapter(io),
      files: new RepositoryFilesAdapter(io),
      forge: new ForgeAdapter(io),
      recordedScans: new RecordedScansAdapter(adapters.cache),
      workTree: adapters.workTree ?? new WorkTreeAdapter(),
      limiter: new LimiterService(
        Math.max(1, Math.min(MAX_HISTORY_READS, availableParallelism())),
      ),
    };
    const origins = new ScanOriginService(ports, this.baselines);

    this.listHistory = new ListHistoryUseCase(ports);
    this.listBranches = new ListBranchesUseCase(ports);
    this.listPullRequests = new ListPullRequestsUseCase(ports);
    this.readRefFacts = new ReadRefFactsUseCase(ports);
    this.readChangeDetail = new ReadChangeDetailUseCase(ports);
    this.readWorkingTree = new ReadWorkingTreeUseCase(ports);
    this.takeScanOrigin = new TakeScanOriginUseCase(origins);
    this.clearWindow = new ClearScanOriginUseCase(this.windows);
    this.clearScanOrigin = new ClearScanOriginUseCase(this.baselines);
    this.adoptScanBaseline = new AdoptScanBaselineUseCase(origins);
    this.pollScanChanges = new PollScanChangesUseCase(
      new ScanFactsService(ports),
      this.baselines,
    );
    this.seedScanBaseline = new SeedScanBaselineUseCase(
      ports.recordedScans,
      this.baselines,
      origins,
    );
    this.beginGitWatch = new BeginGitWatchUseCase(ports, this.windows);
    this.pollGitWatch = new PollGitWatchUseCase(ports, this.windows);
    this.endGitWatch = new EndGitWatchUseCase(this.windows);
  }

  private root(args: Record<string, unknown>): RepositoryRoot {
    return RepositoryRoot.of(resolve(text(args, "repository")));
  }

  async run(op: string, args: Record<string, unknown>): Promise<unknown> {
    switch (op) {
      case "history.list":
        return this.listHistory.execute(this.root(args));
      case "history.branches":
        return this.listBranches.execute(this.root(args));
      case "history.facts":
        return this.readRefFacts.execute(
          this.root(args),
          textList(args, "refs") ?? [],
        );
      case "history.detail":
        return this.readChangeDetail.execute(
          this.root(args),
          text(args, "kind"),
          typeof args.reference === "string" ? args.reference : "",
        );
      case "history.pulls":
        return this.listPullRequests.execute(this.root(args));
      case "changes.take": {
        const root = this.root(args);

        this.taken.set(text(args, "window"), root.value);

        return this.takeScanOrigin.execute(root.value, root);
      }
      case "changes.clear": {
        const window = text(args, "window");

        if (args.closed === true) {
          this.taken.delete(window);

          return this.clearWindow.execute(window, true);
        }

        const root =
          typeof args.repository === "string"
            ? resolve(args.repository)
            : this.taken.get(window);

        return root === undefined
          ? null
          : this.clearScanOrigin.execute(root, false);
      }
      case "changes.adopt": {
        const root = this.root(args);

        return this.adoptScanBaseline.execute(root.value, root);
      }
      case "changes.poll": {
        const root = this.root(args);

        return this.pollScanChanges.execute(root.value, root);
      }
      case "changes.seed": {
        const root = this.root(args);

        return this.seedScanBaseline.execute(root.value, root);
      }
      case "git.begin":
        return this.beginGitWatch.execute(
          text(args, "window"),
          this.root(args),
        );
      case "git.poll":
        return this.pollGitWatch.execute(text(args, "window"), this.root(args));
      case "changes.worktree":
        return this.readWorkingTree.execute(this.root(args));
      case "git.end":
        this.endGitWatch.execute(text(args, "window"));

        return null;
      default:
        throw new Error(`unknown history operation ${op}`);
    }
  }
}
