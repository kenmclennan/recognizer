import type { AppSettingsRepository } from "@recognizer/core";
import { describe, expect, it } from "vitest";

export interface AppSettingsSubject {
  settings: AppSettingsRepository;
  place(text: string): void;
  text(): string | null;
  leftovers(): string[];
}

export function appSettingsCases(
  title: string,
  make: () => AppSettingsSubject,
): void {
  describe(title, () => {
    it("an absent file loads as null", () => {
      expect(make().settings.load()).toBeNull();
    });

    it("store keeps what it is given", () => {
      const { settings } = make();
      const object = { editor: "code", other: [1], recognizer_path: "/x" };

      settings.store(object);

      expect(settings.load()).not.toBeNull();
      expect(settings.load()).toEqual(object);
    });

    it("a second store replaces the first", () => {
      const { settings } = make();

      settings.store({ editor: "code", other: [1] });
      settings.store({ describing: { batch_size: 3 } });

      expect(settings.load()).toEqual({ describing: { batch_size: 3 } });
    });

    it("no temporary file remains after a store", () => {
      const subject = make();

      subject.settings.store({ editor: "code" });

      expect(subject.text()).not.toBeNull();
      expect(subject.leftovers()).toEqual([]);
    });

    it("a file that is not a JSON object is an error naming config.json", () => {
      const subject = make();

      subject.place("[1]");

      expect(() => subject.settings.load()).toThrow(
        /^config\.json must be a JSON object/,
      );
    });

    it("a file that is not JSON is an error naming config.json", () => {
      const subject = make();

      subject.place("not json");

      expect(() => subject.settings.load()).toThrow(
        /^config\.json is not valid JSON/,
      );
    });

    it("a refused load leaves the file's bytes alone", () => {
      for (const text of ["[1]", "not json"]) {
        const subject = make();

        subject.place(text);

        expect(() => subject.settings.load()).toThrow();
        expect(subject.text()).toBe(text);
      }
    });
  });
}
