import type { ExtractionSelection } from "../extraction.js";

export interface RecordedScan {
  readonly files: readonly {
    readonly path: string;
    readonly hash: string;
  }[];
  readonly selection: ExtractionSelection;
  readonly commit?: string | null;
}

export interface RecordedScanRepository {
  read(root: string): readonly RecordedScan[];
}
