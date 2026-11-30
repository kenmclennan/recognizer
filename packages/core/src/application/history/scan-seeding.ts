export class ScanSeeding {
  private readonly refused = new Set<string>();

  constructor(private readonly attempt: (root: string) => Promise<boolean>) {}

  async seed(root: string): Promise<boolean> {
    const seeded = await this.attempt(root);

    if (seeded) {
      this.refused.delete(root);
    } else {
      this.refused.add(root);
    }

    return seeded;
  }

  retryable(watched: (root: string) => boolean): string[] {
    const due = [...this.refused].filter(watched);

    for (const root of due) {
      this.refused.delete(root);
    }

    return due;
  }
}
