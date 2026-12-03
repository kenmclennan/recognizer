import { describe, expect, it } from "vitest";
import { CodePointText } from "../src/domain/measurement/duplication/code-point-text.value-object.js";
import { DuplicationFamily } from "../src/domain/measurement/duplication/duplication-family.value-object.js";
import { DuplicationUnit } from "../src/domain/measurement/duplication/duplication-unit.value-object.js";
import { Similarity } from "../src/domain/measurement/duplication/similarity.value-object.js";

function unit(identity: string, module = "m"): DuplicationUnit {
  return new DuplicationUnit({
    module,
    file: module,
    qualified: identity,
    startLine: 1,
    endLine: 8,
    floorLines: 8,
    startIndex: 0,
    endIndex: 10,
    fingerprints: new Set(),
    identity,
  });
}

describe("rounding and ordering as Python does them", () => {
  it("rounds a three-place tie to even and the percentage of 13 over 16 to 81", () => {
    expect(new Similarity(13 / 16).rounded()).toBe(0.812);
    expect(new Similarity(13 / 16).percent()).toBe(81);
  });

  it("rounds the percentage of 33 over 40 to 82", () => {
    expect(new Similarity(33 / 40).percent()).toBe(82);
  });

  it("writes both figures into a finding", () => {
    const finding = new DuplicationFamily(
      [unit("a"), unit("b")],
      13 / 16,
    ).warning();

    expect(finding.measures).toEqual({ similarity: 0.812 });
    expect(finding.summary).toContain("is 81% similar to");
  });

  it("orders identities that differ only by an astral code point by code point", () => {
    const astral = "\u{1F600}";
    const bmp = "\uFFFD";

    expect(new CodePointText(`x${astral}`).compareTo(`x${bmp}`)).toBe(1);
    expect(`x${astral}` < `x${bmp}`).toBe(true);

    const finding = new DuplicationFamily(
      [unit(`x${astral}`), unit(`x${bmp}`)],
      0.9,
    ).warning();

    expect(finding.id).toBe(`duplication:x${bmp}|x${astral}`);
  });
});
