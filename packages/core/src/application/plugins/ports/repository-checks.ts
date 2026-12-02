import type { PublishedKeyValues } from "../../../domain/configuration/config-inspection.value-object.js";
import type { PolicyRead } from "../../../domain/configuration/policy-document.entity.js";
import type { InstalledPlugin } from "../../../domain/plugins/installed-plugin.js";
import type { CachedScansState } from "../../../domain/scanning/cached-scans.value-object.js";

export type ConfigDocumentRead =
  | { kind: "absent" }
  | { kind: "unparseable"; message: string }
  | { kind: "parsed"; document: unknown };

export type PolicyParse = PolicyRead;

export type PolicyFacts =
  | { kind: "absent" }
  | {
      kind: "read";
      keys: string[];
      parsed: PolicyParse;
    };

export interface RepositoryChecks {
  readonly configDisplayName: string;
  readonly policyDisplayName: string;
  isDirectory(root: string): boolean;
  languages(root: string, scanners: readonly InstalledPlugin[]): string[];
  configDocument(root: string): ConfigDocumentRead;
  configSchemaMessages(document: unknown): string[];
  publishedKeys(root: string): PublishedKeyValues;
  policyFacts(root: string): PolicyFacts;
  scansState(root: string, languages: readonly string[]): CachedScansState;
  sensorSettings(root: string, name: string): Record<string, unknown>;
  suites(root: string): readonly unknown[] | undefined;
}
