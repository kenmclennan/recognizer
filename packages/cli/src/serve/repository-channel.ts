import {
  type HoldRepositoryState,
  HoldRepositoryStateUseCase,
  type PendingStart,
  RepositoryRoot,
  type RepositoryState,
  type RepositoryStateDependencies,
  type ScanChangesPoll,
  ScanSeedingService,
} from "@recognizer/core";
import type { Io } from "../cli.js";
import type { Polls } from "./watch.js";
import {
  type WorkingTreePorts,
  WorkingTreeWatch,
} from "./working-tree-watch.js";

interface Held {
  holder: HoldRepositoryState;
  tree: WorkingTreeWatch;
  watchers: number;
  adoptions: number;
  scanReading: boolean;
  timer: (() => void) | undefined;
}

export class RepositoryChannel {
  private readonly held = new Map<string, Held>();
  private readonly ends = new Map<string, () => void>();
  private readonly seeding: ScanSeedingService;

  constructor(
    private readonly dependencies: () => RepositoryStateDependencies,
    private readonly write: (message: unknown) => void,
    private readonly makeId: () => string,
    private readonly workingTree: WorkingTreePorts,
    private readonly io: Io,
    private readonly polls: Polls,
    private readonly scanChanges: (
      repository: string,
    ) => Promise<ScanChangesPoll>,
    seedBaseline: (repository: string) => Promise<boolean>,
  ) {
    this.seeding = new ScanSeedingService((root) => seedBaseline(root.value));
  }

  private heldFor(repository: string): Held {
    let found = this.held.get(repository);

    if (found === undefined) {
      const holder = new HoldRepositoryStateUseCase(
        RepositoryRoot.of(repository),
        this.dependencies(),
      );

      found = {
        holder,
        tree: new WorkingTreeWatch(this.workingTree, repository, holder),
        watchers: 0,
        adoptions: 0,
        scanReading: false,
        timer: undefined,
      };
      this.held.set(repository, found);
    }

    return found;
  }

  expectStart(repository: string, start: PendingStart): void {
    this.heldFor(repository).holder.expectStart(start);
  }

  releaseStart(repository: string, start: PendingStart): void {
    this.heldFor(repository).holder.releaseStart(start);
  }

  state(repository: string): RepositoryState {
    const { holder } = this.heldFor(repository);

    holder.refresh();

    return holder.current();
  }

  peek(repository: string): RepositoryState {
    return this.heldFor(repository).holder.current();
  }

  scanAdopted(repository: string): void {
    const held = this.heldFor(repository);

    held.adoptions += 1;
    held.holder.scanAdopted();
  }

  reread(repository: string): void {
    this.heldFor(repository).holder.rereadInstalled();
  }

  private interval(held: Held): number {
    return held.holder.active() ? this.polls.activeMs : this.polls.idleMs;
  }

  private async readScanChanges(held: Held): Promise<void> {
    if (held.holder.active() || held.scanReading) {
      return;
    }

    held.scanReading = true;

    const adoptions = held.adoptions;

    try {
      const answer = await this.scanChanges(held.holder.root.value);

      if (answer.changed && adoptions === held.adoptions) {
        held.holder.scanChanged(answer.changes);
      }
    } catch {
      return;
    } finally {
      held.scanReading = false;
    }
  }

  private poll(held: Held): void {
    const tick = () => {
      held.holder.refresh();
      void held.tree.tick().catch(() => undefined);
      void this.readScanChanges(held);
      held.timer = this.io.after(this.interval(held), tick);
    };

    held.timer = this.io.after(this.interval(held), tick);
  }

  watch(repository: string): string {
    const id = this.makeId();
    const held = this.heldFor(repository);
    let unsubscribe: (() => void) | undefined;
    let ended = false;

    this.ends.set(id, () => {
      if (ended) {
        return;
      }

      ended = true;
      unsubscribe?.();
      held.watchers -= 1;

      if (held.watchers === 0 && held.timer !== undefined) {
        held.timer();
        held.timer = undefined;
      }
    });
    held.watchers += 1;

    this.io.after(0, () => {
      if (ended) {
        return;
      }

      held.holder.refresh();
      unsubscribe = held.holder.subscribe((state) =>
        this.write({ stream: id, state }),
      );

      if (held.timer === undefined) {
        this.poll(held);
      }

      void this.runSeed(held, (root) => this.seeding.watched(root));
    });

    return id;
  }

  private async runSeed(
    held: Held,
    attempt: (root: RepositoryRoot) => Promise<boolean>,
  ): Promise<void> {
    const adoptions = held.adoptions;

    try {
      const seeded = await attempt(held.holder.root);

      if (seeded && adoptions === held.adoptions) {
        held.holder.scanSeeded();
      }
    } catch {
      return;
    }
  }

  scanOriginCleared(): void {
    const roots = this.seeding.retryable(
      (root) => (this.held.get(root.value)?.watchers ?? 0) > 0,
    );

    for (const root of roots) {
      const held = this.held.get(root.value);

      if (held !== undefined) {
        void this.runSeed(held, (seedRoot) => this.seeding.seed(seedRoot));
      }
    }
  }

  unwatch(id: string): void {
    this.ends.get(id)?.();
    this.ends.delete(id);
  }

  closeAll(): void {
    for (const end of this.ends.values()) {
      end();
    }

    this.ends.clear();
  }
}
