import { ManifestChecks } from "../../../domain/plugins/manifest-checks.value-object.js";
import type {
  PluginCheckOptions,
  PluginCheckReport,
} from "../../../domain/plugins/plugin-check.value-object.js";
import type { Manifest } from "../../../domain/plugins/plugin-manifest.value-object.js";
import { ManifestReaderService } from "../../services/manifest-reader.service.js";
import {
  type PluginVerbCheckPorts,
  PluginVerbChecksService,
} from "../services/plugin-verb-checks.service.js";
import type { CheckPlugin } from "./check-plugin.port.js";

export type CheckPluginPorts = PluginVerbCheckPorts;

export class CheckPluginUseCase implements CheckPlugin {
  constructor(private readonly ports: CheckPluginPorts) {}

  async check(
    command: string,
    current: number = this.ports.validators.facts.protocol,
    options: PluginCheckOptions = {},
  ): Promise<PluginCheckReport> {
    const { sandbox, validators } = this.ports;
    const directory = sandbox.makeTempDir();
    let checks: ManifestChecks;
    let manifest: Manifest | null = null;

    try {
      const run = new ManifestReaderService(this.ports).run(command, directory);
      const leftovers = sandbox.readDir(directory).map((entry) => entry.name);
      const read = validators.parse(run.stdout);
      const parsed = run.started && run.status === 0 && read.parsed;
      const document = read.parsed ? read.document : null;
      const manifestProblem = parsed ? validators.manifest(document) : null;

      if (parsed && manifestProblem === null) {
        manifest = document as Manifest;
      }

      checks = new ManifestChecks({
        command,
        current,
        run,
        leftovers,
        parsed,
        manifestProblem,
        manifest,
      });
    } finally {
      sandbox.removeDir(directory);
    }

    return {
      command,
      manifest,
      results: [
        ...checks.results(),
        ...(await new PluginVerbChecksService(this.ports).results(
          command,
          manifest,
          options,
        )),
      ],
    };
  }
}
