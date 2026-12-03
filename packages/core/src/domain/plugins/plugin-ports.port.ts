import type { CheckSandbox } from "./check-sandbox.port.js";
import type { DocumentValidators } from "./document-validators.port.js";
import type { PluginRegistrations } from "./plugin-registrations.port.js";
import type { PluginTemplates } from "./plugin-templates.port.js";
import type { Programs } from "./programs.port.js";
import type { RepositoryChecks } from "./repository-checks.port.js";

export interface PluginPorts {
  readonly programs: Programs;
  readonly validators: DocumentValidators;
  readonly sandbox: CheckSandbox;
  readonly registrations: PluginRegistrations;
  readonly templates: PluginTemplates;
  readonly repository: RepositoryChecks;
}
