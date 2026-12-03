import type {
  RepositoryRoot,
  ScanCacheRepository,
  ScanFileText,
} from "../../src/index.js";

export class FakeScanCache implements ScanCacheRepository {
  readonly files = new Map<string, readonly ScanFileText[]>();
  fallback: readonly ScanFileText[] = [];

  read(root: RepositoryRoot): readonly ScanFileText[] {
    return this.files.get(root.value) ?? this.fallback;
  }
}
