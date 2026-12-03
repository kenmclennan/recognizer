export class Invocation {
  private constructor(readonly words: readonly string[]) {}

  static of(words: readonly string[]): Invocation {
    return new Invocation([...words]);
  }
}
