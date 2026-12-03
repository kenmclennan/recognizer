import type { ProgramOnPath } from "./programs.port.js";

export interface PluginPrograms {
  locate(program: string): string | null;
  onPath(prefixes: readonly string[]): ProgramOnPath[];
}
