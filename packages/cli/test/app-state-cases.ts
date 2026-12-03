import { describe, expect, it } from "vitest";
import type { AppStateSubject } from "./app-state-subject.js";

interface Stores<Value> {
  load(): unknown;
  store(value: Value): void;
}

export function appStateCases<Value>(
  title: string,
  make: () => AppStateSubject<Stores<Value>>,
  first: Value,
  second: Value,
): void {
  describe(title, () => {
    it("an absent file loads as null", () => {
      expect(make().repository.load()).toBeNull();
    });

    it("store keeps what it is given", () => {
      const { repository } = make();

      repository.store(first);

      expect(repository.load()).not.toBeNull();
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
  });
}
