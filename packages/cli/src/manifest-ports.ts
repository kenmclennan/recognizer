import { PluginRegistrationsAdapter } from "./adapters/filesystem/plugin-registrations-adapter.js";
import { DocumentValidatorsAdapter } from "./adapters/plugins/document-validators-adapter.js";
import { ProgramsAdapter } from "./adapters/plugins/programs-adapter.js";
import type { Io } from "./cli.js";

export const documentValidators = new DocumentValidatorsAdapter();

export function manifestPorts(io: Io): {
  programs: ProgramsAdapter;
  validators: DocumentValidatorsAdapter;
  registrations: PluginRegistrationsAdapter;
  manifests: ProgramsAdapter;
} {
  const programs = new ProgramsAdapter(io, documentValidators);

  return {
    programs,
    validators: documentValidators,
    manifests: programs,
    registrations: new PluginRegistrationsAdapter(io),
  };
}
