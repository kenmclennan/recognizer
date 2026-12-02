export class SetupProgress {
  private constructor(private readonly value: unknown) {}

  static of(scanEvent: unknown): SetupProgress {
    return new SetupProgress(scanEvent);
  }

  line(): string | null {
    const value = this.value;

    if (!this.isRecord(value)) {
      return null;
    }

    if (value.event === "phase" && value.phase === "extract") {
      return this.extractPhaseLine(value);
    }

    if (value.event === "plugin" && value.phase === "extract") {
      return this.pluginLanguageLine(value);
    }

    if (value.event === "entry" && value.phase === "extract") {
      return typeof value.name === "string" && value.name !== ""
        ? this.languageLine(value.name, "done", null)
        : null;
    }

    return value.event === "structure" ? this.structureSetupLine(value) : null;
  }

  private isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private languageLine(
    name: string,
    state: "reading" | "done",
    files: number | null,
  ): string {
    return JSON.stringify({ event: "language", name, state, files });
  }

  private extractPhaseLine(value: Record<string, unknown>): string | null {
    if (value.state === "current") {
      return JSON.stringify({ event: "extract-current" });
    }

    if (value.state !== "run") {
      return null;
    }

    const { languages } = value;
    const names =
      Array.isArray(languages) &&
      languages.every((one) => typeof one === "string" && one !== "")
        ? languages
        : null;

    return JSON.stringify({ event: "languages", names });
  }

  private pluginLanguageLine(value: Record<string, unknown>): string | null {
    const { name, data } = value;

    if (typeof name !== "string" || name === "" || !this.isRecord(data)) {
      return null;
    }

    const files =
      data.unit === "files" && this.isCount(data.total) ? data.total : null;

    if (data.event === "start") {
      return this.languageLine(name, "reading", files);
    }

    return data.event === "progress" && data.unit === "files"
      ? this.languageLine(name, "reading", files)
      : null;
  }

  private structureSetupLine(value: Record<string, unknown>): string | null {
    if (value.state === "run") {
      return JSON.stringify({
        event: "duplication",
        state: "comparing",
        files: null,
      });
    }

    return (value.state === "done" || value.state === "failed") &&
      this.isCount(value.files)
      ? JSON.stringify({
          event: "duplication",
          state: value.state,
          files: value.files,
        })
      : null;
  }
}
