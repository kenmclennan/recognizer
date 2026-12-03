import { describe, expect, it } from "vitest";
import { DirectoryPath } from "../../src/domain/configuration/directory-path.value-object.js";

describe("DirectoryPath", () => {
  it.each([
    ["/work/demo", "/work", "demo"],
    ["/work/demo/", "/work", "demo"],
    ["demo", ".", "demo"],
    ["/demo", "/", "demo"],
  ])("%s sits in %s under the name %s", (text, parent, name) => {
    const path = DirectoryPath.of(text);

    expect(path.parent()).toBe(parent);
    expect(path.name()).toBe(name);
  });
});
