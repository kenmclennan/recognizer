export class ShellWord {
  constructor(private readonly text: string) {}

  quoted(): string {
    return /^[A-Za-z0-9_./:@%+=,-]+$/.test(this.text)
      ? this.text
      : `'${this.text.replaceAll("'", "'\\''")}'`;
  }
}
