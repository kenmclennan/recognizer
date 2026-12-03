export interface CheckpointFacts {
  readonly counts?: { readonly measured: number };
  readonly stopped?: { readonly measured: number };
  readonly partial?: { readonly measured: number };
}

export class Checkpoint {
  constructor(private readonly facts: CheckpointFacts) {}

  isCheckpoint(): boolean {
    return this.facts.partial !== undefined || this.facts.stopped !== undefined;
  }

  measured(): number | null {
    const measured =
      this.facts.counts?.measured ??
      this.facts.stopped?.measured ??
      this.facts.partial?.measured;

    return typeof measured === "number" ? measured : null;
  }

  replaces(existing: CheckpointFacts | null): boolean {
    if (existing === null) {
      return true;
    }

    const kept = new Checkpoint(existing);

    if (kept.isCheckpoint()) {
      return true;
    }

    const before = kept.measured();
    const now = this.measured();

    return !(before !== null && now !== null && now < before);
  }
}

export class Replacement {
  static readonly ALWAYS = new Replacement(false);
  static readonly GUARDED = new Replacement(true);

  private constructor(private readonly guarded: boolean) {}

  allows(
    existing: () => CheckpointFacts | null,
    incoming: CheckpointFacts,
  ): boolean {
    return !this.guarded || new Checkpoint(incoming).replaces(existing());
  }
}
