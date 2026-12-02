import type { RepositoryWireFields } from "@recognizer/core";

export type StructureScan = {
  file: string;
  language: string;
  repository: RepositoryWireFields;
};

export type ScanReport = {
  scans: StructureScan[];
  notices: string[];
};
