import type { RepositoryWire } from "@recognizer/core";

export type StructureScan = {
  file: string;
  language: string;
  repository: RepositoryWire;
};

export type ScanReport = {
  scans: StructureScan[];
  notices: string[];
};
