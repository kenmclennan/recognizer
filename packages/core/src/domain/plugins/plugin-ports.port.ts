import type { CheckSandbox } from "./check-sandbox.port.js";
import type { DocumentValidators } from "./document-validators.port.js";
import type { PluginCommands } from "./plugin-commands.port.js";
import type { PluginManifests } from "./plugin-manifests.port.js";
import type { PluginPrograms } from "./plugin-programs.port.js";
import type { PluginRegistrations } from "./plugin-registrations.port.js";
import type { PluginTemplates } from "./plugin-templates.port.js";
import type { Programs } from "./programs.port.js";
import type { RepositoryChecks } from "./repository-checks.port.js";
import type { SampleRepositories } from "./sample-repositories.port.js";

export interface PluginPorts {
  readonly programs: Programs;
  readonly commands: PluginCommands;
  readonly manifests: PluginManifests;
  readonly located: PluginPrograms;
  readonly samples: SampleRepositories;
  readonly validators: DocumentValidators;
  readonly sandbox: CheckSandbox;
  readonly registrations: PluginRegistrations;
  readonly templates: PluginTemplates;
  readonly repository: RepositoryChecks;
}
