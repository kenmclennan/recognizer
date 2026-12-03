import { Instant } from "./instant.value-object.js";
import type { RunKind } from "./run-record.value-object.js";

export const RUN_LOG_KEEP = 50;

export const HISTORY_KINDS = ["scan", "sense"] as const;

const NAME = /^(\d{8}T\d{9}Z-(?:scan|sense|describe|measure|setup))\.json$/;

export class RunFileName {
  private constructor(readonly text: string) {}

  static of(text: string): RunFileName {
    return new RunFileName(text);
  }

  static at(epoch: number, kind: string): RunFileName {
    const text = Instant.at(epoch).iso().replace(/[-:]/g, "").replace(".", "");

    return new RunFileName(`${text}-${kind}.json`);
  }

  isRunFile(): boolean {
    return NAME.test(this.text);
  }

  isHistory(): boolean {
    return (
      this.isRunFile() &&
      HISTORY_KINDS.some((kind) => this.text.endsWith(`-${kind}.json`))
    );
  }

  isScan(): boolean {
    return this.isRunFile() && this.text.endsWith("-scan.json");
  }

  runId(): string {
    return NAME.exec(this.text)?.[1] ?? this.text;
  }
}

export class RunFileNames {
  private constructor(private readonly names: readonly string[]) {}

  static of(names: Iterable<string>): RunFileNames {
    return new RunFileNames([...names]);
  }

  private runFiles(): string[] {
    return this.names.filter((name) => RunFileName.of(name).isRunFile());
  }

  placed(startedAt: number, kind: string): RunFileName {
    const existing = new Set(this.names);
    let epoch = startedAt;

    while (existing.has(RunFileName.at(epoch, kind).text)) {
      epoch += 1;
    }

    return RunFileName.at(epoch, kind);
  }

  expired(): string[] {
    const records = this.runFiles().sort();

    return records.slice(0, Math.max(0, records.length - RUN_LOG_KEEP));
  }

  runIds(kind?: RunKind): string[] {
    return this.runFiles()
      .sort()
      .reverse()
      .map((name) => RunFileName.of(name).runId())
      .filter((id) => kind === undefined || id.endsWith(`-${kind}`));
  }
}
