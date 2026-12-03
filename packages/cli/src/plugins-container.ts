import type { PluginPorts } from "@recognizer/core";
import { CheckSandboxAdapter } from "./adapters/plugins/check-sandbox-adapter.js";
import { PluginTemplatesAdapter } from "./adapters/plugins/plugin-templates-adapter.js";
import { RepositoryChecksAdapter } from "./adapters/plugins/repository-checks-adapter.js";
import type { Io } from "./cli.js";
import { manifestPorts } from "./manifest-ports.js";

export function pluginPorts(io: Io): PluginPorts {
  const manifest = manifestPorts(io);

  return {
    ...manifest,
    commands: manifest.programs,
    located: manifest.programs,
    samples: manifest.programs,
    sandbox: new CheckSandboxAdapter(io),
    templates: new PluginTemplatesAdapter(),
    repository: new RepositoryChecksAdapter(io),
  };
}
