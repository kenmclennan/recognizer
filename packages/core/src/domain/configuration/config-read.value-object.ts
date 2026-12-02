export type ConfigSection = "scanners" | "sensors" | "tests";
export type ConfigRead = "all" | readonly ConfigSection[];

export class ConfigReads {
  private constructor(private readonly read: ConfigRead) {}

  static of(read: ConfigRead): ConfigReads {
    return new ConfigReads(read);
  }

  readsAnyConfig(): boolean {
    return this.read === "all" || this.read.length > 0;
  }

  readsSensors(): boolean {
    return this.read === "all" || this.read.includes("sensors");
  }

  projected(document: unknown): unknown {
    if (
      this.read === "all" ||
      typeof document !== "object" ||
      document === null ||
      Array.isArray(document)
    ) {
      return document;
    }

    const keep = new Set<string>(this.read);

    if (keep.has("sensors")) {
      keep.add("tests");
    }

    return Object.fromEntries(
      Object.entries(document).filter(([key]) => keep.has(key)),
    );
  }
}
