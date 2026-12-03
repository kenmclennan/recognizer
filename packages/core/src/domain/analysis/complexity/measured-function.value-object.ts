export class MeasuredFunction {
  constructor(
    readonly identity: string,
    readonly qualified: string,
    readonly startLine: number,
    readonly endLine: number,
    readonly complexity: number,
  ) {}

  keyIn(module: string): string {
    return `${module}::${this.qualified}`;
  }
}
