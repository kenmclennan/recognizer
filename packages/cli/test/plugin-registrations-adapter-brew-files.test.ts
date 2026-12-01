import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderUnit } from "../../../tools/scripts/render-homebrew.mjs";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { loadUnits } from "../../../tools/scripts/units.mjs";
import { PluginRegistrationsAdapter } from "../src/adapters/filesystem/plugin-registrations-adapter.js";
import { ioOverFolders } from "./plugin-registrations-subject.js";

const ROOT = join(import.meta.dirname, "../../..");

describe("the Homebrew registration files", () => {
  it("the committed formulae register nine readable plugins", () => {
    const root = makeTempDir("recognizer-brew-registrations-");
    const rendered = join(root, "rendered");
    const optBin = join(root, "opt-bin");
    const keg = join(root, "keg");
    const homebrew = join(root, "brew");

    mkdirSync(keg, { recursive: true });
    mkdirSync(homebrew, { recursive: true });

    for (const unit of loadUnits(ROOT)) {
      renderUnit(ROOT, unit.unit, "1.0.0", "a".repeat(64), rendered);
    }

    for (const unit of loadUnits(ROOT)) {
      for (const one of unit.formulae) {
        const text = renderedText(rendered, one.formula);
        const file = /plugins\/([^"]+)"\)\.write <<~JSON/.exec(text)?.[1] ?? "";
        const body = /<<~JSON\n([\s\S]*?)\n\s*JSON\n/.exec(text)?.[1] ?? "";

        writeFileSync(join(keg, file), body.replaceAll("#{opt_bin}", optBin));
        symlinkSync(join(keg, file), join(homebrew, file));
      }
    }

    const entries = new PluginRegistrationsAdapter(
      ioOverFolders({ homebrew, user: join(root, "user") }),
    ).entries();

    expect(entries.unreadable).toEqual([]);
    expect(entries.plugins).toHaveLength(9);
    expect(entries.describer?.name).toBe("claude");
    expect(entries.plugins.map((plugin) => plugin.kind).sort()).toEqual([
      "describer",
      "scanner",
      "scanner",
      "scanner",
      "scanner",
      "scanner",
      "sensor",
      "sensor",
      "sensor",
    ]);
    expect(entries.plugins.map((plugin) => plugin.name).sort()).toEqual(
      [
        "python",
        "typescript",
        "kotlin",
        "csharp",
        "rust",
        "crap",
        "mutation",
        "structural",
        "claude",
      ].sort(),
    );
  });
});

function renderedText(rendered: string, formula: string): string {
  return readFileSync(join(rendered, "Formula", `${formula}.rb`), "utf8");
}
