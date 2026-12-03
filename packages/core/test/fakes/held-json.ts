import { InvalidRequest } from "../../src/index.js";

export class HeldJson {
  value: unknown = null;
  text: string | null = null;
  unreadable = false;
  stores = 0;

  place(text: string): void {
    this.text = text;

    try {
      this.value = JSON.parse(text);
      this.unreadable = false;
    } catch {
      this.value = null;
      this.unreadable = true;
    }
  }

  loadAs<Held>(parsed: (json: unknown) => Held | null, absent: Held): Held {
    if (this.unreadable) {
      throw new InvalidRequest(["the stored file is not valid JSON"]);
    }

    if (this.value === null) {
      return absent;
    }

    const held = parsed(structuredClone(this.value));

    if (held === null) {
      throw new InvalidRequest([
        "the stored file holds an entry in the wrong form",
      ]);
    }

    return held;
  }

  stored(value: unknown): void {
    this.value = structuredClone(value);
    this.text = null;
    this.unreadable = false;
    this.stores += 1;
  }
}
