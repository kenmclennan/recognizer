import {
  type ConfigurationPorts,
  ConfigurationUseCases,
  type SetupScan,
  type SetupScanOutcome,
  type SetupSurveyRepository,
  setupReadsOver,
} from "@recognizer/core";
import { ConfigAdapter } from "./adapters/filesystem/config-adapter.js";
import { ConfigKeysAdapter } from "./adapters/filesystem/config-keys-adapter.js";
import { PolicyAdapter } from "./adapters/filesystem/policy-adapter.js";
import { RepositoryFilesAdapter } from "./adapters/filesystem/repository-files-adapter.js";
import { ScanLockAdapter } from "./adapters/filesystem/scan-lock-adapter.js";
import { SetupFilesAdapter } from "./adapters/filesystem/setup-files-adapter.js";
import { YamlKeyedTextAdapter } from "./adapters/filesystem/yaml-keyed-text-adapter.js";
import { KeyOwnersAdapter } from "./adapters/plugins/key-owners-adapter.js";
import { ProgramsAdapter } from "./adapters/plugins/programs-adapter.js";
import { ScannersAdapter } from "./adapters/plugins/scanners-adapter.js";
import { SurveyPluginsAdapter } from "./adapters/plugins/survey-plugins-adapter.js";
import { AssistantAdapter } from "./adapters/system/assistant-adapter.js";
import { ClockAdapter } from "./adapters/system/clock-adapter.js";
import { type Io, packageVersion } from "./cli.js";
import { CompositionRoot } from "./composition-root.js";
import { environmentIo } from "./environment-io.js";
import { documentValidators } from "./manifest-ports.js";
import { pluginPorts } from "./plugins-container.js";

export interface ConfigurationOptions {
  environment?: Readonly<Record<string, string>>;
  scan: SetupScan;
  surveys: SetupSurveyRepository;
}

export class UnavailableSetupScan implements SetupScan {
  async extract(): Promise<SetupScanOutcome> {
    return {
      ok: false,
      reason: "the extract-only scan is not available here",
    };
  }
}

export class ConfigurationComposition {
  constructor(
    private readonly io: Io,
    private readonly options: ConfigurationOptions,
  ) {}

  ports(): ConfigurationPorts {
    const own =
      this.options.environment === undefined
        ? this.io
        : environmentIo(this.io, this.options.environment);

    return {
      files: new SetupFilesAdapter(own),
      listing: new RepositoryFilesAdapter(own),
      plugins: new SurveyPluginsAdapter(own),
      assistant: new AssistantAdapter(own),
      scan: this.options.scan,
      surveys: this.options.surveys,
      keys: new ConfigKeysAdapter(),
      keyedText: new YamlKeyedTextAdapter(),
      keyOwners: new KeyOwnersAdapter(own),
      config: new ConfigAdapter(own, "all"),
      policy: new PolicyAdapter(own),
      policyDocuments: new CompositionRoot().policyDocuments(own),
      programs: new ProgramsAdapter(own, documentValidators),
      lock: new ScanLockAdapter(own),
      clock: new ClockAdapter(own),
      reads: setupReadsOver({
        plugins: pluginPorts(own),
        scanners: new ScannersAdapter(own),
      }),
      json: JSON,
      version: packageVersion(),
    };
  }

  useCases(): ConfigurationUseCases {
    return new ConfigurationUseCases(this.ports());
  }
}
