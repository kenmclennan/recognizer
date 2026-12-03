import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type { ParsedDocument } from "../plugins/document-validators.port.js";
import type {
  PluginEvent,
  SuiteDuration,
} from "../plugins/plugin-event.event.js";
import type { ManifestRead } from "../plugins/plugin-manifest.value-object.js";
import type {
  ProgramRun,
  ProgramRunOptions,
} from "../plugins/programs.port.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunScope } from "../shared/run-scope.value-object.js";

export interface SensorProgram {
  readonly name: string;
  readonly command: string[];
  readonly manifest?: string[];
}

export interface SpawnCall {
  readonly root: RepositoryRoot;
  readonly name: string;
  readonly command: string[];
  readonly manifest: string[] | null;
  readonly commit: string;
  readonly output: string;
  readonly scope: RunScope;
  readonly env: Record<string, string>;
  readonly limits: PluginLimits;
  readonly onEvent: (name: string, event: PluginEvent) => void;
  readonly reporting: () => boolean;
}

export interface Spawned {
  readonly reason: string | null;
  readonly stopped?: boolean;
  readonly command: string[];
  readonly status: number | null;
  readonly stderr: string;
  readonly diagnosis: Diagnosis | null;
  readonly firstWorked: number | null;
  readonly suites: SuiteDuration[];
}

export interface Sensors {
  probe(
    program: string,
    args: string[],
  ): { started: boolean; status: number | null };
  runCheck(words: readonly string[], options: ProgramRunOptions): ProgramRun;
  parseCheck(text: string): ParsedDocument;
  readManifest(limits: PluginLimits, command: string[]): ManifestRead;
  spawn(call: SpawnCall): Promise<Spawned>;
}
