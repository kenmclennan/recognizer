import type {
  FindingEntry,
  ManifestRead,
  ParsedDocument,
  PluginEvent,
  ProgramRun,
  SensorFindings,
  SensorGap,
  Sensors,
  SpawnCall,
  Spawned,
} from "../../src/index.js";
import type { FakeFindingsRepository } from "./fake-findings-repository.js";

export interface InventedSensor {
  name: string;
  runsTests: boolean;
  held: boolean;
  scoped?: boolean;
  display?: string;
  install?: string;
  listed?: boolean;
  unreadable?: string;
  manifestCommand?: string[];
  runCommand?: string[];
  findings?: FindingEntry[];
  settings?: unknown[];
}

export interface ScriptedRun {
  events?: PluginEvent[];
  document?: Partial<SensorFindings>;
  spawned?: Partial<Spawned>;
}

export class FakeSensors implements Sensors {
  readonly scripted = new Map<string, ScriptedRun>();
  findings: FakeFindingsRepository | null = null;
  readonly installed = new Map<string, InventedSensor>();
  readonly suites: string[] = [];
  readonly unavailable = new Set<string>();
  readonly answers: { gaps: SensorGap[]; notes?: SensorGap[] }[] = [];
  readonly ran: { name: string; command: string[] }[] = [];
  readonly calls: { name: string; commit: string; output: string }[] = [];
  started: Promise<void>;
  private signalStarted: () => void = () => {};
  private release: () => void = () => {};
  private readonly releasing: Promise<void>;

  constructor(private readonly log: string[]) {
    this.started = new Promise((resolve) => {
      this.signalStarted = resolve;
    });
    this.releasing = new Promise((resolve) => {
      this.release = resolve;
    });
  }

  releaseHeld(): void {
    this.release();
  }

  probe(program: string): { started: boolean; status: number | null } {
    return [...this.unavailable].some((name) => program.endsWith(name))
      ? { started: false, status: null }
      : { started: true, status: 0 };
  }

  runCheck(): ProgramRun {
    const answer = this.answers.shift() ?? { gaps: [] };

    return {
      started: true,
      status: 0,
      stdout: JSON.stringify(answer),
      stderr: "",
    };
  }

  parseCheck(text: string): ParsedDocument {
    return { parsed: true, document: JSON.parse(text) };
  }

  readManifest(_limits: unknown, command: string[]): ManifestRead {
    const known = [...this.installed.values()].some(
      (one) => one.manifestCommand?.join(" ") === command.join(" "),
    );

    return known
      ? { ok: true, manifest: { version: "1", metrics: [] } as never }
      : { ok: false, reason: `${command.join(" ")} could not be started` };
  }

  async spawn(call: SpawnCall): Promise<Spawned> {
    this.calls.push({
      name: call.name,
      commit: call.commit,
      output: call.output,
    });
    this.log.push(`sense:${call.name}`);
    this.ran.push({ name: call.name, command: [...call.command] });

    if (this.installed.get(call.name)?.held) {
      this.signalStarted();
      await this.releasing;
    }

    const script = this.scripted.get(call.name);

    for (const event of script?.events ?? []) {
      call.onEvent(call.name, event);
    }

    if (!call.reporting() && this.findings !== null) {
      const document: SensorFindings = {
        sensor: { name: call.name, version: "1" },
        commit: call.commit,
        modified: false,
        settings: {},
        findings: [],
        ...script?.document,
      };

      this.findings.stored.set(call.name, {
        name: call.name,
        status: "read",
        document,
      });
    }

    return {
      reason: null,
      command: call.command,
      status: 0,
      stderr: "",
      diagnosis: null,
      firstWorked: null,
      suites: [],
      ...script?.spawned,
    };
  }
}
