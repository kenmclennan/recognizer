import type { Clock } from "../../../domain/shared/clock.port.js";

interface Remembered {
  readonly key: string;
  readonly at: number;
  readonly found: { readonly ok: boolean };
}

export class MemoisedComparisonsService {
  static readonly LIMIT = 16;
  static readonly FOUND_MS = 600_000;
  static readonly FAILED_MS = 60_000;

  private memo: Remembered[] = [];
  private readonly flights = new Map<string, Promise<unknown>>();

  constructor(private readonly clock: Clock) {}

  async once<T extends { ok: boolean }>(
    key: string,
    compute: () => Promise<T>,
  ): Promise<T> {
    const remembered = this.remembered<T>(key);

    if (remembered !== undefined) {
      return remembered;
    }

    const flying = this.flights.get(key);

    if (flying !== undefined) {
      return (await flying) as T;
    }

    const flight = compute().then((found) => {
      this.remember(key, found);

      return found;
    });

    this.flights.set(key, flight);

    try {
      return await flight;
    } finally {
      this.flights.delete(key);
    }
  }

  private remembered<T>(key: string): T | undefined {
    const now = this.clock.now();

    this.memo = this.memo.filter(
      (entry) =>
        now - entry.at <
        (entry.found.ok
          ? MemoisedComparisonsService.FOUND_MS
          : MemoisedComparisonsService.FAILED_MS),
    );

    return this.memo.find((entry) => entry.key === key)?.found as T | undefined;
  }

  private remember(key: string, found: { ok: boolean }): void {
    this.memo.push({ key, at: this.clock.now(), found });

    while (this.memo.length > MemoisedComparisonsService.LIMIT) {
      this.memo.shift();
    }
  }
}
