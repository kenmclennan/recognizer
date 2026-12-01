export interface ScanFileText {
  readonly file: string;
  readonly text: string;
}

export interface ScanCacheRepository {
  read(root: string): readonly ScanFileText[];
}
