import { describe, expect, it } from "vitest";
import { main, resolveTag, servedVersion, tagFor } from "./tap-release-tag.mjs";

describe("tap-release-tag", () => {
  it("maps a served version to its v-prefixed tag", () => {
    expect(tagFor("0.1.253")).toBe("v0.1.253");
    expect(resolveTag("0.1.253", ["v0.1.252", "v0.1.253"])).toBe("v0.1.253");
  });

  it("fails naming the tag when the served version has none", () => {
    expect(() => resolveTag("0.1.253", ["v0.1.252"])).toThrow(/v0\.1\.253/);
  });

  it("reads the version from brew's cask json", () => {
    const json = JSON.stringify({ casks: [{ version: "0.1.253" }] });

    expect(servedVersion(json)).toBe("0.1.253");
  });

  it("fails when the tap serves no cask version", () => {
    expect(() => servedVersion(JSON.stringify({ casks: [] }))).toThrow(
      /no version/,
    );
  });

  it("trusts the tap between tapping it and reading the cask", () => {
    const calls = [];
    const exec = (command, args) => {
      calls.push([command, ...args].join(" "));

      if (args[0] === "info") {
        return JSON.stringify({ casks: [{ version: "0.1.253" }] });
      }

      return "abc\trefs/tags/v0.1.253\n";
    };

    main(exec);

    expect(calls.slice(0, 3)).toEqual([
      "brew tap kenmclennan/tap",
      "brew trust kenmclennan/tap",
      "brew info --json=v2 --cask kenmclennan/tap/recognizer",
    ]);
  });
});
