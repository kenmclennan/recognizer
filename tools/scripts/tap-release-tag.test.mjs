import { describe, expect, it } from "vitest";
import { resolveTag, servedVersion, tagFor } from "./tap-release-tag.mjs";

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
});
