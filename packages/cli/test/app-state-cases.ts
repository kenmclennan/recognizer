import { describe, expect, it } from "vitest";
import type { AppStateSubject } from "./app-state-subject.js";

interface Stores<Value> {
  load(): unknown;
  store(value: Value): void;
}

export interface AppStateValues<Value> {
  first: Value;
  second: Value;
  empty: unknown;
  malformed: unknown;
}

export function appStateCases<Value>(
  title: string,
  make: () => AppStateSubject<Stores<Value>>,
  { first, second, empty, malformed }: AppStateValues<Value>,
): void {
  describe(title, () => {
    it("an absent file loads as empty", () => {
      expect(make().repository.load()).toEqual(empty);
    });

    it("store keeps what it is given", () => {
      const { repository } = make();

      repository.store(first);

      expect(repository.load()).not.toEqual(empty);
      expect(repository.load()).toEqual(first);
    });

    it("a second store replaces the first", () => {
      const { repository } = make();

      repository.store(first);
      repository.store(second);

      expect(repository.load()).toEqual(second);
    });

    it("no .tmp file remains after store", () => {
      const subject = make();

      subject.repository.store(first);

      expect(subject.text()).not.toBeNull();
      expect(subject.leftovers()).toEqual([]);
    });

    it("an unreadable file fails to load as not valid JSON", () => {
      const subject = make();

      subject.place("not json");

      expect(() => subject.repository.load()).toThrow("not valid JSON");
    });

    it("an unreadable file's bytes are unchanged until a store", () => {
      const subject = make();

      subject.place("not json");

      expect(() => subject.repository.load()).toThrow();
      expect(subject.text()).toBe("not json");

      subject.repository.store(first);

      expect(subject.repository.load()).toEqual(first);
    });

    it("a file with one malformed entry fails to load and keeps its bytes", () => {
      const subject = make();
      const text = JSON.stringify(malformed);

      subject.place(text);

      expect(() => subject.repository.load()).toThrow("in the wrong form");
      expect(subject.text()).toBe(text);
    });
  });
}
