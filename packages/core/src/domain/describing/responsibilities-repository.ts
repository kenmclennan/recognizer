import type { Responsibilities } from "./responsibilities.js";

export interface StampedResponsibilities {
  responsibilities: Responsibilities;
  modifiedAtMs: number | null;
}

export interface ResponsibilitiesRepository {
  read(root: string): Responsibilities;
  readWithTime(root: string): StampedResponsibilities;
  write(root: string, responsibilities: Responsibilities): void;
  hash(root: string): string;
}
