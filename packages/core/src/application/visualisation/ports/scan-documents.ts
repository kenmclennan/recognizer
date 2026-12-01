import type { Repository } from "../../../domain/repository.js";

export interface ScanDocuments {
  readonly schemaVersion: number;
  readonly breakingVersions: readonly number[];
  text(path: string): string;
  repository(
    inputs: readonly { language: string | null; document: unknown }[],
    mode: "validated" | "unchecked",
  ): Repository;
}
