import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { StoredAppSettings } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { StoredAppSettings as CoreStoredAppSettings } from "../../../core/src/index.js";
import { FakeAppSettings } from "../../../core/test/fakes/fake-app-settings.js";
import { AppSettingsAdapter } from "../../src/adapters/filesystem/app-settings-adapter.js";
import { appSettingsCases } from "../app-settings-cases.js";
import { ioOver, realSubject } from "../app-settings-subject.js";

appSettingsCases(
  "AppSettings contract (fake)",
  () => {
    const fake = new FakeAppSettings();
    let refused: string | null = null;

    return {
      settings: fake,
      place: (text) => {
        refused = null;

        try {
          const value = JSON.parse(text);

          fake.failLoad =
            typeof value === "object" && value !== null && !Array.isArray(value)
              ? null
              : "config.json must be a JSON object";
          fake.object = fake.failLoad === null ? value : null;
          refused = fake.failLoad === null ? null : text;
        } catch (error) {
          refused = text;
          fake.failLoad = `config.json is not valid JSON: ${(error as Error).message}`;
        }
      },
      text: () =>
        refused ?? (fake.object === null ? null : JSON.stringify(fake.object)),
      leftovers: () => [],
    };
  },
  (object) => CoreStoredAppSettings.of(object),
);

appSettingsCases(
  "AppSettings contract (real adapter)",
  () => realSubject((io) => new AppSettingsAdapter(io)),
  (object) => StoredAppSettings.of(object),
);

describe("AppSettings contract (real adapter) folder", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realSubject((io) => new AppSettingsAdapter(io));

    expect(existsSync(subject.folder)).toBe(false);

    subject.settings.store(StoredAppSettings.of({ editor: "code" }));

    expect(
      JSON.parse(readFileSync(join(subject.folder, "config.json"), "utf8")),
    ).toEqual({ editor: "code" });
  });

  it("the file is config.json in the app config folder", () => {
    const subject = realSubject((io) => new AppSettingsAdapter(io));

    subject.settings.store(StoredAppSettings.of({ editor: "code" }));

    expect(readFileSync(join(subject.folder, "config.json"), "utf8")).toBe(
      '{\n  "editor": "code"\n}\n',
    );
  });

  it("the file is under HOME's Application Support folder when no override is set", () => {
    const written: string[] = [];
    const io = {
      ...ioOver(undefined, "/home/someone"),
      exists: () => false,
      writeFile: (path: string) => {
        written.push(path);
      },
      rename: (_from: string, to: string) => {
        written.push(to);
      },
      pid: () => 1,
    };

    new AppSettingsAdapter(io).store(StoredAppSettings.of({}));

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/config.json",
    );
  });
});
