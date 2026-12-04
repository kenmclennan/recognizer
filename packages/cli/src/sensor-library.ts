import {
  type PolicyRule,
  type Repository,
  RepositoryRoot,
} from "@recognizer/core";
import { PolicyAdapter } from "./adapters/filesystem/policy-adapter.js";
import { StructureAdapter } from "./adapters/filesystem/structure-adapter.js";
import { nodeIo } from "./cli.js";
import { CompositionRoot } from "./composition-root.js";

export { sensorFindingsDocument } from "./adapters/filesystem/findings-translator.js";
export { SourceFilesAdapter } from "./adapters/filesystem/source-files-adapter.js";
export { PublishedLanguagesAdapter } from "./adapters/plugins/published-languages-adapter.js";
export { DigestAdapter } from "./adapters/system/digest-adapter.js";
export { nodeIo } from "./cli.js";
export { validateFindings } from "./findings-document.js";
export { DuplicatedLines } from "./structure-overlay.js";

export function loadStructureInputs(root: string): {
  repository: Repository;
  policy: readonly PolicyRule[] | null;
} {
  const io = nodeIo();

  return {
    repository: new StructureAdapter(io).read(RepositoryRoot.of(root)),
    policy: new PolicyAdapter(io).rules(RepositoryRoot.of(root)),
  };
}

export function installedScannerPlugins() {
  return new CompositionRoot().discoverScanners(nodeIo()).discover().scanners;
}
