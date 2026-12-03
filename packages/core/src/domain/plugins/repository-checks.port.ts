import type { PublishedKeyValues } from "../configuration/config-inspection.value-object.js";
import type { PolicyRead } from "../configuration/policy-document.entity.js";
import type { ScannerQueries } from "../scanning/scanners.port.js";
import type { Git } from "../shared/git.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { InstalledPlugin } from "./installed-plugin.entity.js";

export type ConfigDocumentRead =
  | { readonly kind: "absent" }
  | { readonly kind: "unparseable"; readonly message: string }
  | { readonly kind: "parsed"; readonly document: unknown };

export type PolicyParse = PolicyRead;

export type PolicyFacts =
  | { readonly kind: "absent" }
  | {
      readonly kind: "read";
      readonly keys: string[];
      readonly parsed: PolicyParse;
    };

export type SuitesRead =
  | { readonly kind: "read"; readonly suites: readonly unknown[] | undefined }
  | { readonly kind: "unreadable"; readonly message: string };

export interface RepositoryChecks
  extends Pick<ScannerQueries, "readCached" | "currentHash">,
    Pick<Git, "commit" | "dirtyPaths"> {
  readonly configDisplayName: string;
  readonly policyDisplayName: string;
  isDirectory(root: RepositoryRoot): boolean;
  languages(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): string[];
  configDocument(root: RepositoryRoot): ConfigDocumentRead;
  configSchemaMessages(document: unknown): string[];
  publishedKeys(root: RepositoryRoot): PublishedKeyValues;
  policyFacts(root: RepositoryRoot): PolicyFacts;
  sensorSettings(root: RepositoryRoot, name: string): Record<string, unknown>;
  suites(root: RepositoryRoot): SuitesRead;
}
