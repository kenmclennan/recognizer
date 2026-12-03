import type { DocumentValidators } from "../../domain/plugins/document-validators.port.js";
import { Plugin } from "../../domain/plugins/plugin.entity.js";
import {
  MANIFEST_TIMEOUT_MS,
  type ManifestRead,
  type ManifestRun,
} from "../../domain/plugins/plugin-manifest.value-object.js";
import type { Programs } from "../../domain/plugins/programs.port.js";

export interface ManifestReaderPorts {
  readonly programs: Programs;
  readonly validators: DocumentValidators;
}

export class ManifestReaderService {
  constructor(private readonly ports: ManifestReaderPorts) {}

  run(command: string, cwd?: string, leading: string[] = []): ManifestRun {
    return this.ports.programs.run(command, [...leading, "manifest"], {
      timeoutMs: MANIFEST_TIMEOUT_MS,
      ...(cwd === undefined ? {} : { cwd }),
    });
  }

  read(command: string): ManifestRead {
    return Plugin.interpret(command, this.run(command), this.ports.validators);
  }

  readCommand(words: readonly string[]): ManifestRead {
    const [program, ...rest] = words as [string, ...string[]];

    return Plugin.interpret(
      words.join(" "),
      this.ports.programs.run(program, rest, {
        timeoutMs: MANIFEST_TIMEOUT_MS,
      }),
      this.ports.validators,
    );
  }

  readOf(prefix: readonly string[]): ManifestRead {
    const [program, ...leading] = prefix as [string, ...string[]];

    return Plugin.interpret(
      prefix.join(" "),
      this.run(program, undefined, leading),
      this.ports.validators,
    );
  }
}
