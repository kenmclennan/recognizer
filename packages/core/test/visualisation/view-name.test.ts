import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { InvalidRequest, showView, ViewName } from "../../src/index.js";
import { VisualisationWorld } from "./world.js";

const root = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const table: { name: string; ok: boolean }[] = JSON.parse(
  readFileSync(join(root, "fixtures", "view-names", "syntax.json"), "utf8"),
);

describe("ViewName", () => {
  it("agrees with every row of the shared table", () => {
    expect(table).toHaveLength(19);

    for (const row of table) {
      expect(ViewName.isValid(row.name), JSON.stringify(row.name)).toBe(row.ok);
      expect(ViewName.parse(row.name) !== null, JSON.stringify(row.name)).toBe(
        row.ok,
      );
    }
  });

  it("holds the text it parsed", () => {
    expect(ViewName.parse("overview")?.value).toBe("overview");
    expect(String(ViewName.parse("overview"))).toBe("overview");
  });

  it("puts the bound between the 64th and 65th character", () => {
    expect(ViewName.MAX_LENGTH).toBe(64);
    expect(ViewName.isValid("a".repeat(64))).toBe(true);
    expect(ViewName.isValid("a".repeat(65))).toBe(false);
  });

  it("refuses a bad name through a use case with the same message", () => {
    const world = new VisualisationWorld();

    expect(() => showView(world.ports, { root: "/r", name: "-bad" })).toThrow(
      new InvalidRequest([
        "invalid view name: -bad (letters, digits, - and _, starting with a letter or digit, at most 64)",
      ]),
    );
  });

  it("accepts every committed saved view name", () => {
    const files = readdirSync(join(root, "fixtures", "views")).filter((file) =>
      file.endsWith(".json"),
    );

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      expect(ViewName.isValid(file.slice(0, -".json".length)), file).toBe(true);
    }
  });
});
