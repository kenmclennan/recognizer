import { describe, expect, it } from "vitest";
import { CheckLanguages } from "../../src/index.js";

describe("CheckLanguages", () => {
  it("lists each language once, in order, and no scanner when the config names none", () => {
    expect(
      CheckLanguages.of(["rust", "python", "rust"], {}).environment(),
    ).toEqual({ RECOGNIZER_LANGUAGES: "python,rust", RECOGNIZER_SCANNERS: "" });
  });

  it("pairs a listed language with the scanner the config names for it, and drops a choice for a language not listed", () => {
    expect(
      CheckLanguages.of(["python", "typescript"], {
        python: "python-alt",
        kotlin: "kotlin-alt",
      }).environment(),
    ).toEqual({
      RECOGNIZER_LANGUAGES: "python,typescript",
      RECOGNIZER_SCANNERS: "python=python-alt",
    });
  });

  it("tells an empty list when no language is detected", () => {
    expect(
      CheckLanguages.of([], { python: "python-alt" }).environment(),
    ).toEqual({ RECOGNIZER_LANGUAGES: "", RECOGNIZER_SCANNERS: "" });
  });
});
