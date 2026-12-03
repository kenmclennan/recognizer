import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Manifest, Plugin, type ProgramRun } from "../../src/index.js";

export class PluginVerbFactory {
  private readonly examples = resolve(
    __dirname,
    "../../../../schema/manifest-examples/valid",
  );

  scanner(): Plugin {
    return new Plugin(this.manifest("scanner.json"));
  }

  sensor(): Plugin {
    return new Plugin(this.manifest("sensor-crap.json"));
  }

  describer(): Plugin {
    return new Plugin(this.manifest("describer.json"));
  }

  run(overrides: Partial<ProgramRun> = {}): ProgramRun {
    return { started: true, status: 0, stdout: "", stderr: "", ...overrides };
  }

  event(value: object): string {
    return `recognizer-event ${JSON.stringify(value)}`;
  }

  private manifest(file: string): Manifest {
    return JSON.parse(
      readFileSync(resolve(this.examples, file), "utf8"),
    ) as Manifest;
  }
}
