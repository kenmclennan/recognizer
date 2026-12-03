export class Utf8Source {
  private static readonly DECODER = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  });

  constructor(
    readonly file: string,
    readonly bytes: Uint8Array,
  ) {}

  text(): string | null {
    try {
      return Utf8Source.DECODER.decode(this.bytes);
    } catch {
      return null;
    }
  }

  skipped(label: string): string {
    return `${label}: skipped ${this.file}: not valid UTF-8\n`;
  }
}
