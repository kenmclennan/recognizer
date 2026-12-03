import type { PluginPrograms, ProgramOnPath } from "../../src/index.js";
import type { FakePrograms } from "./fake-programs.js";

export class FakePluginPrograms implements PluginPrograms {
  constructor(private readonly programs: FakePrograms) {}

  locate(program: string): string | null {
    return this.programs.find(program);
  }

  onPath(prefixes: readonly string[]): ProgramOnPath[] {
    return this.programs.listOnPath(prefixes);
  }
}
