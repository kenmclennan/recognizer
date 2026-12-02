import { describe, expect, it } from "vitest";
import {
  type AppSettings,
  CoreSettings,
  type PublishedDefaults,
  StoredAppSettings,
} from "../../src/index.js";
import { FakeAppSettings } from "../fakes/fake-app-settings.js";

const none = { describerSettings: () => [] };

function settings(editor: string): AppSettings {
  return {
    editor,
    describing: {
      batch_size: 8,
      confirm_above_usd: 2.5,
      published: { model: "opus" },
    },
    setup: { model: "opus" },
  };
}

function published(model: string | null) {
  return {
    describerSettings: () =>
      model === null
        ? []
        : [{ key: "model", scope: "machine", default: model }],
  };
}

function held(object: Record<string, unknown>): FakeAppSettings {
  return FakeAppSettings.holding(object);
}

function saveWith(
  fake: FakeAppSettings,
  given: AppSettings,
  defaults: PublishedDefaults,
) {
  const saved = StoredAppSettings.loadedFrom(fake).saved(given, defaults);

  if (saved.object !== null) {
    fake.store(saved.object);
  }

  return saved;
}

function save(fake: FakeAppSettings, given: AppSettings) {
  return saveWith(fake, given, published("alpha-model"));
}

describe("stored app settings", () => {
  it("an absent config stores nothing", () => {
    const empty = { editor: "", describing: {}, setup: {} };

    expect(StoredAppSettings.of(null).stored()).toEqual({
      problem: null,
      stored: empty,
    });
    expect(StoredAppSettings.of({}).stored()).toEqual({
      problem: null,
      stored: empty,
    });
  });

  it("a config stores only what it holds", () => {
    const read = StoredAppSettings.of({
      describing: { batch_size: 8 },
    }).stored();

    expect(read.stored?.describing).toEqual({ batch_size: 8 });
    expect(read.stored?.setup).toEqual({});
    expect(
      StoredAppSettings.of({ describing: null, setup: null }).stored().stored,
    ).toEqual({ editor: "", describing: {}, setup: {} });
  });

  it("a recognizer_path in the config is ignored", () => {
    for (const path of ["bin/recognizer", 4]) {
      expect(
        StoredAppSettings.of({ recognizer_path: path }).stored().problem,
      ).toBeNull();
    }
  });

  it("a malformed config is rejected", () => {
    expect(StoredAppSettings.of({ editor: 3 }).stored().problem).toBe(
      "editor in config.json must be a string",
    );
    expect(
      StoredAppSettings.loadedFrom(held({ editor: 3 })).read(none, false),
    ).toEqual({
      problem: "editor in config.json must be a string",
      settings: null,
    });
  });

  it("the editor is trimmed when read", () => {
    expect(
      StoredAppSettings.of({ editor: "  Sublime Text " }).stored().stored
        ?.editor,
    ).toBe("Sublime Text");
  });

  it("a multi-line editor is refused and nothing is stored", () => {
    const fake = held({ editor: "code" });
    const before = structuredClone(fake.object);

    expect(save(fake, settings("code\nrm x")).problem).toBe(
      "the editor must be a single line",
    );
    expect(save(fake, settings("code\rrm x")).problem).toBe(
      "the editor must be a single line",
    );
    expect(fake.object).not.toBeNull();
    expect(fake.object).toEqual(before);
    expect(fake.stores).toBe(0);
  });

  it("saving a blank editor removes its key", () => {
    const fake = held({ editor: "code" });

    expect(save(fake, settings("")).problem).toBeNull();
    expect(fake.stores).toBe(1);
    expect(fake.object).not.toHaveProperty("editor");
  });

  it("saving writes nothing when validation fails", () => {
    const fake = held({ editor: "code" });
    const bad = settings("");

    bad.describing.batch_size =
      (CoreSettings.machine().setting("describing.batch_size")
        .maximum as number) + 1;

    expect(save(fake, bad).problem).toMatch(/^describing\.batch_size/);
    expect(fake.object).not.toBeNull();
    expect(fake.object).toEqual({ editor: "code" });
    expect(fake.stores).toBe(0);
  });

  it("the editor is trimmed when saved", () => {
    const fake = held({ other: 1 });

    save(fake, settings("  code "));

    expect(fake.object?.editor).toBe("code");
    expect(fake.object?.other).toBe(1);
  });

  it("a value problem is returned by save and save writes nothing", () => {
    const fake = held({ editor: "code" });
    const bad = settings("");

    bad.describing.published.model = "-x";

    expect(save(fake, bad).problem).toMatch(/^describing\.model/);
    expect(fake.object).not.toBeNull();
    expect(fake.object).toEqual({ editor: "code" });
    expect(fake.stores).toBe(0);
  });

  it("save writes describing as given and omits an unknown model", () => {
    const fake = held({ editor: "code" });

    save(fake, settings(""));

    expect(fake.object?.describing).toEqual({
      model: "opus",
      batch_size: 8,
      confirm_above_usd: 2.5,
    });

    const unknown = settings("");

    unknown.describing.published = {};
    saveWith(fake, unknown, published(null));

    expect(fake.object?.describing).toEqual({
      batch_size: 8,
      confirm_above_usd: 2.5,
    });
  });

  it("an unknown key survives a save that changes setup", () => {
    const fake = held({ other: [1], setup: { model: "alpha", x: 1 } });

    expect(
      StoredAppSettings.loadedFrom(fake).read(none, false).settings?.setup
        .model,
    ).toBe("alpha");

    save(fake, settings(""));

    expect(fake.object?.other).toEqual([1]);
    expect(fake.object?.setup).toEqual({ model: "opus" });
  });

  it("a leftover scanning key is dropped on save", () => {
    const fake = held({
      editor: "code",
      scanning: { describe: true, sensors: "yes" },
      recognizer_path: "/x",
    });

    expect(
      StoredAppSettings.loadedFrom(fake).read(none, false).settings?.editor,
    ).toBe("code");
    expect(StoredAppSettings.of({ scanning: 3 }).stored().problem).toBeNull();

    save(fake, settings("code"));

    expect(fake.object).not.toHaveProperty("scanning");
    expect(fake.object?.editor).toBe("code");
    expect(fake.object?.recognizer_path).toBe("/x");
  });

  it("a read fills every field and an unknown model is null", () => {
    const fake = held({ editor: "code", describing: { batch_size: 8 } });
    const read = StoredAppSettings.loadedFrom(fake).read(none, true);

    expect(read.problem).toBeNull();
    expect(read.settings).toEqual({
      editor: "code",
      describing: {
        batch_size: 8,
        confirm_above_usd: CoreSettings.machine().setting(
          "describing.confirm_above_usd",
        ).default,
        published: {},
      },
      setup: { model: CoreSettings.machine().setting("setup.model").default },
    });
  });

  it("saving one changed key into an empty config writes only that key", () => {
    const fake = new FakeAppSettings();
    const changed = structuredClone(
      StoredAppSettings.loadedFrom(fake).read(published("alpha-model"), true)
        .settings,
    ) as AppSettings;

    changed.describing.batch_size = 6;

    expect(fake.object).toBeNull();

    saveWith(fake, changed, published("alpha-model"));

    expect(fake.object).toEqual({ describing: { batch_size: 6 } });
  });

  it("saving unchanged values into an empty config writes no keys", () => {
    const fake = new FakeAppSettings();
    const read = StoredAppSettings.loadedFrom(fake).read(
      published("alpha-model"),
      true,
    );

    expect(read.settings).not.toBeNull();

    saveWith(fake, read.settings as AppSettings, published("alpha-model"));

    expect(fake.stores).toBe(1);
    expect(fake.object).toEqual({});
  });

  it("a stored key stays when it equals the published value", () => {
    const fake = held({ describing: { batch_size: 7 } });
    const read = StoredAppSettings.loadedFrom(fake).read(
      published("alpha-model"),
      true,
    );

    saveWith(fake, read.settings as AppSettings, published("alpha-model"));

    expect(fake.object).toEqual({ describing: { batch_size: 7 } });
  });

  it("shape is checked and values are not", () => {
    const problem = (object: Record<string, unknown>) =>
      StoredAppSettings.of(object).stored().problem;

    expect(problem({ describing: 3 })).toBe(
      "describing in config.json must be an object",
    );
    expect(problem({ describing: { batch_size: "1" } })).toBe(
      "describing.batch_size in config.json must be a number",
    );
    expect(
      problem({ describing: { model: "a", confirm_above_usd: "9" } }),
    ).toBe("describing.confirm_above_usd in config.json must be a number");
    expect(problem({ setup: 3 })).toBe(
      "setup in config.json must be an object",
    );
    expect(problem({ setup: { model: 1 } })).toBe(
      "setup.model in config.json must be a string",
    );
    expect(problem({ describing: { model: "-x", batch_size: 99 } })).toBeNull();
  });

  it("a mixed describing with one invalid key reads as a problem naming it", () => {
    const object = { describing: { batch_size: 7, model: "-x" } };

    expect(StoredAppSettings.of(object).stored().problem).toBeNull();
    expect(
      StoredAppSettings.loadedFrom(held(object)).read(none, false).problem,
    ).toMatch(/^describing\.model/);
  });

  it("a published key stored beside the two numbers reads back and a save of the unchanged read keeps the section", () => {
    const stored = { model: "opus", effort: "low", batch_size: 8 };
    const fake = held({ describing: { ...stored } });
    const read = StoredAppSettings.loadedFrom(fake).read(none, false);

    expect(read.settings?.describing.published).toEqual({
      model: "opus",
      effort: "low",
    });

    saveWith(fake, read.settings as AppSettings, none);

    expect(fake.object?.describing).toEqual(stored);
  });

  it("a save that changes only batch_size writes only that key", () => {
    const fake = new FakeAppSettings();
    const changed = structuredClone(
      StoredAppSettings.loadedFrom(fake).read(published("alpha-model"), true)
        .settings,
    ) as AppSettings;

    changed.describing.batch_size = 5;
    saveWith(fake, changed, published("alpha-model"));

    expect(fake.object).toEqual({ describing: { batch_size: 5 } });
  });

  it("a stored describing is read for describe and its problem names config.json", () => {
    expect(StoredAppSettings.of(null).describing()).toEqual({});
    expect(StoredAppSettings.of({ editor: 3 }).describing()).toEqual({});
    expect(
      StoredAppSettings.of({ describing: { batch_size: 3 } }).describing(),
    ).toEqual({
      batch_size: 3,
    });
    expect(() =>
      StoredAppSettings.of({
        describing: {
          batch_size:
            (CoreSettings.machine().setting("describing.batch_size")
              .maximum as number) + 1,
        },
      }).describing(),
    ).toThrow(/^describing\.batch_size in config\.json must be a whole number/);
  });

  it("a camelCase describing config keeps its values through read and save", () => {
    const fake = held({
      describing: { batchSize: 3, confirmAboveUsd: 9 },
    });
    const read = StoredAppSettings.loadedFrom(fake).read(
      published("alpha-model"),
      true,
    );

    expect(read.settings?.describing).toMatchObject({
      batch_size: 3,
      confirm_above_usd: 9,
    });

    saveWith(fake, read.settings as AppSettings, published("alpha-model"));

    expect(fake.object?.describing).toEqual({
      batch_size: 3,
      confirm_above_usd: 9,
    });
    expect(
      StoredAppSettings.of({ describing: { batchSize: 3 } }).describing(),
    ).toEqual({
      batch_size: 3,
    });
  });
});
