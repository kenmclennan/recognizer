export class SourceFileName {
  constructor(readonly name: string) {}

  extension(): string | null {
    const dot = this.name.lastIndexOf(".");

    return dot === -1 ? null : this.name.slice(dot).toLowerCase();
  }
}
