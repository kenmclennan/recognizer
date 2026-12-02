import { SENSOR_PROGRAM_PREFIX } from "../sensor-program.js";
import type { PluginKind } from "./plugin-manifest.value-object.js";

export const KINDS: readonly PluginKind[] = ["scanner", "sensor", "describer"];

export class PluginProgram {
  private static readonly PREFIXES: Readonly<Record<PluginKind, string>> = {
    scanner: "recognizer-scan-",
    sensor: SENSOR_PROGRAM_PREFIX,
    describer: "recognizer-describe-",
  };

  constructor(
    readonly kind: PluginKind,
    readonly name: string,
  ) {}

  static prefixes(): string[] {
    return KINDS.map((kind) => PluginProgram.PREFIXES[kind]);
  }

  static named(program: string): PluginProgram | null {
    const kind = KINDS.find((one) => {
      const prefix = PluginProgram.PREFIXES[one];

      return program.startsWith(prefix) && program.length > prefix.length;
    });

    return kind === undefined
      ? null
      : new PluginProgram(
          kind,
          program.slice(PluginProgram.PREFIXES[kind].length),
        );
  }

  text(): string {
    return `${PluginProgram.PREFIXES[this.kind]}${this.name}`;
  }
}
