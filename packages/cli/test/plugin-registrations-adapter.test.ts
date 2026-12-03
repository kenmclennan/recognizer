import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { PluginRegistrationsAdapter } from "../src/adapters/filesystem/plugin-registrations-adapter.js";
import {
  registrationCases,
  registrationText,
} from "./plugin-registrations-cases.js";
import { realSubject } from "./plugin-registrations-subject.js";

const real = () => realSubject((io) => new PluginRegistrationsAdapter(io));

registrationCases("PluginRegistrationsAdapter", real);

describe("PluginRegistrationsAdapter writes", () => {
  it("register writes the file and leaves no temp file behind", () => {
    const subject = real();

    subject.registrations.register({
      kind: "sensor",
      name: "crap",
      command: ["/bin/crap"],
      manifest: ["/bin/crap", "manifest"],
      source: "user",
    });

    expect(readdirSync(subject.folders.user)).toEqual(["sensor-crap.json"]);
    expect(subject.registrations.entries().plugins[0]?.manifest).toEqual([
      "/bin/crap",
      "manifest",
    ]);
  });
});

describe("PluginRegistrationsAdapter reads Homebrew links", () => {
  function keg(): string {
    return makeTempDir("recognizer-keg-");
  }

  it("a registration file reached through a symbolic link is read", () => {
    const subject = real();
    const target = join(keg(), "sensor-crap.json");

    writeFileSync(target, registrationText("sensor", "crap"));
    mkdirSync(subject.folders.homebrew, { recursive: true });
    symlinkSync(target, join(subject.folders.homebrew, "sensor-crap.json"));

    expect(subject.present("homebrew", "sensor-crap.json")).toBe(true);

    const { plugins } = subject.registrations.entries();

    expect(plugins.map((plugin) => [plugin.name, plugin.source])).toEqual([
      ["crap", "homebrew"],
    ]);
  });

  it("a dangling link is listed as unreadable", () => {
    const subject = real();
    const folder = keg();
    const good = join(folder, "sensor-crap.json");
    const gone = join(folder, "sensor-mutation.json");

    writeFileSync(good, registrationText("sensor", "crap"));
    writeFileSync(gone, registrationText("sensor", "mutation"));
    mkdirSync(subject.folders.homebrew, { recursive: true });
    symlinkSync(good, join(subject.folders.homebrew, "sensor-crap.json"));
    symlinkSync(gone, join(subject.folders.homebrew, "sensor-mutation.json"));
    rmSync(gone);
    subject.place(
      "user",
      "scanner-rust.json",
      registrationText("scanner", "rust"),
      Date.now() / 1000,
    );

    expect(existsSync(gone)).toBe(false);
    expect(subject.present("homebrew", "sensor-mutation.json")).toBe(false);

    const entries = subject.registrations.entries();

    expect(entries.plugins.map((plugin) => plugin.name).sort()).toEqual([
      "crap",
      "rust",
    ]);
    expect(entries.unreadable).toHaveLength(1);
    expect(entries.unreadable[0]?.path).toBe(
      join(subject.folders.homebrew, "sensor-mutation.json"),
    );
    expect(entries.unreadable[0]?.reason).toMatch(/could not be read: ENOENT/);
  });

  it("a directory named like a registration file is ignored", () => {
    const subject = real();

    mkdirSync(join(subject.folders.homebrew, "x.json"), { recursive: true });

    const entries = subject.registrations.entries();

    expect(entries.plugins).toEqual([]);
    expect(entries.unreadable).toEqual([]);
  });
});
