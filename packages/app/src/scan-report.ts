export type StructureScan = {
  file: string;
  language: string;
  document: unknown;
};

export type ScanReport = {
  scans: StructureScan[];
  notices: string[];
};
