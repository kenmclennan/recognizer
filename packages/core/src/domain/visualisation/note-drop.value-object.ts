export class NoteDrop {
  constructor(private readonly midpoints: readonly number[]) {}

  indexAt(y: number): number {
    const at = this.midpoints.findIndex((midpoint) => midpoint >= y);

    return at === -1 ? this.midpoints.length : at;
  }
}
