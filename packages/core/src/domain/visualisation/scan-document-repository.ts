import type { Repository } from "../repository.js";

export interface ScanDocumentRepository {
  readonly schemaVersion: number;
  readonly breakingVersions: readonly number[];
  text(path: string): string;
  repository(
    inputs: readonly { language: string | null; document: unknown }[],
    mode: "validated" | "unchecked",
  ): Repository;
}
