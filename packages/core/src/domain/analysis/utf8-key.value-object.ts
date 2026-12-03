export class Utf8Key {
  private readonly bytes: readonly number[];

  private constructor(readonly text: string) {
    const bytes: number[] = [];

    for (const character of text) {
      const codePoint = character.codePointAt(0) as number;
      const lone = codePoint >= 0xd800 && codePoint <= 0xdfff;

      bytes.push(...Utf8Key.encode(lone ? 0xfffd : codePoint));
    }

    this.bytes = bytes;
  }

  static of(text: string): Utf8Key {
    return new Utf8Key(text);
  }

  compareTo(other: Utf8Key): number {
    const a = this.bytes;
    const b = other.bytes;
    const shared = Math.min(a.length, b.length);

    for (let i = 0; i < shared; i += 1) {
      if (a[i] !== b[i]) {
        return (a[i] as number) < (b[i] as number) ? -1 : 1;
      }
    }

    return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
  }

  private static encode(codePoint: number): number[] {
    if (codePoint < 0x80) {
      return [codePoint];
    }

    if (codePoint < 0x800) {
      return [0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f)];
    }

    if (codePoint < 0x10000) {
      return [
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      ];
    }

    return [
      0xf0 | (codePoint >> 18),
      0x80 | ((codePoint >> 12) & 0x3f),
      0x80 | ((codePoint >> 6) & 0x3f),
      0x80 | (codePoint & 0x3f),
    ];
  }
}
