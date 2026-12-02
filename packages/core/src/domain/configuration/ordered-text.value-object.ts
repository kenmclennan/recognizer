export class OrderedText {
  private constructor(private readonly text: string) {}

  static of(text: string): OrderedText {
    return new OrderedText(text);
  }

  compareTo(other: string): number {
    if (this.text < other) {
      return -1;
    }

    return this.text > other ? 1 : 0;
  }
}
