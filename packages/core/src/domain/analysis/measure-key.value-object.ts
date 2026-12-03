export class MeasureKey {
  constructor(readonly text: string) {}

  module(): string {
    const at = this.text.indexOf("::");

    return at === -1 ? this.text : this.text.slice(0, at);
  }
}
