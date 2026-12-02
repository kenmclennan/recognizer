export class CommandWords {
  private constructor(readonly argv: string[]) {}

  static of(argv: string[]): CommandWords {
    return new CommandWords(argv);
  }

  static parse(text: string): CommandWords {
    const words: string[] = [];
    let word = "";
    let started = false;
    let quoted = false;

    for (const character of text) {
      if (quoted) {
        if (character === "'") {
          quoted = false;
        } else {
          word += character;
        }
      } else if (character === "'") {
        quoted = true;
        started = true;
      } else if (/\s/.test(character)) {
        if (started) {
          words.push(word);
          word = "";
          started = false;
        }
      } else {
        word += character;
        started = true;
      }
    }

    if (started) {
      words.push(word);
    }

    return new CommandWords(words);
  }

  withoutRepository(): CommandWords {
    const at = this.argv.indexOf("--repository");

    return at === -1
      ? this
      : new CommandWords([
          ...this.argv.slice(0, at),
          ...this.argv.slice(at + 2),
        ]);
  }
}
