import type { Principle } from "../principles.js";
import type { ParsedDocument } from "./document-validators.port.js";
import type { FindingEntry } from "./finding-sentence.value-object.js";
import type { PlaceholderDeclaration } from "./placeholder-set.value-object.js";

export type PluginKind = "scanner" | "sensor" | "describer";

export const MANIFEST_TIMEOUT_MS = 10_000;

export const OPEN_RUN_LIMIT_MS = 600_000;

export interface Manifest {
  readonly kind: PluginKind;
  readonly name: string;
  readonly display: string;
  readonly description?: string;
  readonly expansion?: string;
  readonly settings_title?: string;
  readonly version: string;
  readonly protocol: number;
  readonly install: string;
  readonly check: boolean;
  readonly long_running: boolean;
  readonly time_limit_seconds?: number;
  readonly units: string[];
  readonly settings: unknown[];
  readonly languages?: unknown[];
  readonly scan_schema_version?: number;
  readonly metrics?: unknown[];
  readonly findings?: FindingEntry[];
  readonly principles?: Principle[];
  readonly runs_tests?: boolean;
  readonly suite_keys?: { readonly section: unknown; readonly keys: unknown[] };
  readonly placeholders?: Record<string, PlaceholderDeclaration>;
  readonly reports_tests?: boolean;
  readonly scoped?: boolean;
  readonly narrowed_by_policy?: boolean;
  readonly planned_work?: { readonly verb: string };
  readonly setup_survey?: { readonly order: number };
  readonly log_path?: string;
  readonly prompt_version?: string;
  readonly prices?: Record<
    string,
    { readonly input: number; readonly output: number }
  >;
}

export type ManifestRead =
  | { readonly ok: true; readonly manifest: Manifest }
  | { readonly ok: false; readonly reason: string };

export interface ManifestRun {
  readonly started: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut?: boolean;
}

export interface ManifestReader {
  manifest(value: unknown): string | null;
  parse(text: string): ParsedDocument;
}

export interface PluginFacts {
  readonly protocol: number;
  readonly scanSchemaVersion: number;
  readonly scanBreakingVersions: readonly number[];
  readonly findingsVersion: number;
}

export type LeftDocument =
  | { readonly state: "absent" }
  | { readonly state: "invalid"; readonly message: string }
  | { readonly state: "valid"; readonly document: Record<string, unknown> };

export interface ProtocolProblem {
  readonly severity: "warn" | "fail";
  readonly reason: string;
}
