export interface StoredTicks {
  readonly describe: boolean;
  readonly ticked: string[];
  readonly only_view: boolean;
  readonly suites: Record<string, { ticked: string[]; known: string[] }>;
  readonly folds: string[];
}

export interface ScanTicksRepository {
  load(): unknown;
  store(all: Record<string, StoredTicks>): void;
}
