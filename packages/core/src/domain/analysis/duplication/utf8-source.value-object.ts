import type { RepositoryRoot } from "../../shared/repository-root.value-object.js";
import type { SourceFiles } from "../source-files.port.js";

export class Utf8Source {
  private static readonly DECODER = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  });

  private constructor(
    readonly file: string,
    readonly text: string | null,
    private readonly problem: string | null,
  ) {}

  static readFrom(
    source: SourceFiles,
    root: RepositoryRoot,
    file: string,
  ): Utf8Source {
    let bytes: Uint8Array;

    try {
      bytes = source.readBytes(root, file);
    } catch (error) {
      return new Utf8Source(
        file,
        null,
        `could not be read: ${(error as Error).message}`,
      );
    }

    return Utf8Source.of(file, bytes);
  }

  private static of(file: string, bytes: Uint8Array): Utf8Source {
    try {
      return new Utf8Source(file, Utf8Source.DECODER.decode(bytes), null);
    } catch {
      return new Utf8Source(file, null, "not valid UTF-8");
    }
  }

  skipped(label: string): string {
    return `${label}: skipped ${this.file}: ${this.problem}\n`;
  }
}
