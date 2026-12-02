export interface StoredTicks {
  describe: boolean;
  ticked: string[];
  only_view: boolean;
  suites: Record<string, { ticked: string[]; known: string[] }>;
  folds: string[];
}

export interface ScanTicksRepository {
  load(): unknown;
  store(all: Record<string, StoredTicks>): void;
}
