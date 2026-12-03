import {
  type DocumentValidators,
  joinPath,
  MANIFEST_TIMEOUT_MS,
  type ManifestRead,
  ManifestReply,
  type PluginCommands,
  type PluginManifests,
  type PluginPrograms,
  type ProgramOnPath,
  type ProgramRun,
  type ProgramRunOptions,
  type ProgramStartOptions,
  type Programs,
  type RunningProgram,
  type SampleCommit,
  type SampleRepositories,
} from "@recognizer/core";
import type { Io } from "../../cli.js";

export class ProgramsAdapter
  implements
    Programs,
    PluginCommands,
    PluginManifests,
    PluginPrograms,
    SampleRepositories
{
  private static readonly SAMPLE_STEPS = [
    ["init", "-q"],
    ["add", "-A"],
    ["commit", "-q", "-m", "sample"],
  ];

  constructor(
    private readonly io: Io,
    private readonly validators: DocumentValidators,
  ) {}

  private directories(): string[] {
    return (this.io.env("PATH") ?? "").split(":").filter((one) => one !== "");
  }

  find(name: string): string | null {
    for (const directory of this.directories()) {
      const path = joinPath(directory, name);

      if (this.io.exists(path)) {
        return path;
      }
    }

    return null;
  }

  listOnPath(prefixes: readonly string[]): ProgramOnPath[] {
    const seen = new Set<string>();
    const found: ProgramOnPath[] = [];

    for (const directory of this.directories()) {
      let entries: ReturnType<Io["readDir"]>;

      try {
        entries = this.io.readDir(directory);
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (
          entry.kind === "directory" ||
          seen.has(entry.name) ||
          !prefixes.some((prefix) => entry.name.startsWith(prefix))
        ) {
          continue;
        }

        seen.add(entry.name);
        found.push({ name: entry.name, directory });
      }
    }

    return found;
  }

  unreadableOnPath(): string[] {
    const folders: string[] = [];

    for (const directory of this.directories()) {
      try {
        this.io.readDir(directory);
      } catch {
        folders.push(directory);
      }
    }

    return folders;
  }

  run(
    program: string,
    args: string[],
    options: ProgramRunOptions = {},
  ): ProgramRun {
    return this.io.run(program, args, options);
  }

  start(
    program: string,
    args: string[],
    options: ProgramStartOptions = {},
  ): RunningProgram {
    return this.io.runAsync(program, args, options);
  }

  after(ms: number, run: () => void): () => void {
    const timer = setTimeout(run, ms);

    return () => clearTimeout(timer);
  }

  manifest(words: readonly string[], cwd?: string): ProgramRun {
    return this.runWords(words, {
      timeoutMs: MANIFEST_TIMEOUT_MS,
      ...(cwd === undefined ? {} : { cwd }),
    });
  }

  readProgram(prefix: readonly string[]): ManifestRead {
    return new ManifestReply(
      prefix.join(" "),
      this.manifest([...prefix, "manifest"]),
    ).read(this.validators);
  }

  readCommand(words: readonly string[]): ManifestRead {
    return new ManifestReply(words.join(" "), this.manifest(words)).read(
      this.validators,
    );
  }

  check(words: readonly string[], options: ProgramRunOptions): ProgramRun {
    return this.runWords(words, options);
  }

  guide(words: readonly string[], cwd: string): ProgramRun {
    return this.runWords(words, { cwd });
  }

  invoke(words: readonly string[], options: ProgramRunOptions): ProgramRun {
    return this.runWords(words, options);
  }

  launch(
    words: readonly string[],
    options: ProgramStartOptions,
  ): RunningProgram {
    const [program, ...args] = words as [string, ...string[]];

    return this.start(program, args, options);
  }

  locate(program: string): string | null {
    return this.find(program);
  }

  onPath(prefixes: readonly string[]): ProgramOnPath[] {
    return this.listOnPath(prefixes);
  }

  head(repository: string): string | null {
    const head = this.git(repository, "rev-parse", "HEAD");

    return head.started && head.status === 0 ? head.stdout.trim() : null;
  }

  commitSample(repository: string): SampleCommit {
    for (const step of ProgramsAdapter.SAMPLE_STEPS) {
      const done = this.git(repository, ...step);

      if (!done.started || done.status !== 0) {
        return { made: false, failedStep: step[0] as string };
      }
    }

    return {
      made: true,
      commit: this.git(repository, "rev-parse", "HEAD").stdout.trim(),
    };
  }

  private runWords(
    words: readonly string[],
    options: ProgramRunOptions,
  ): ProgramRun {
    const [program, ...args] = words as [string, ...string[]];

    return this.run(program, args, options);
  }

  private git(repository: string, ...args: string[]): ProgramRun {
    return this.run("git", [
      "-C",
      repository,
      "-c",
      "user.name=recognizer",
      "-c",
      "user.email=recognizer@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ]);
  }
}
