import { describe, expect, it } from "vitest";
import { PluginEnvironment } from "../../src/index.js";

const LOGIN = { PATH: "/usr/bin:/bin", HOME: "/h" };
const FOLDER = "/t/commands";

describe("PluginEnvironment.from", () => {
  it("puts the toolchain folder first on PATH", () => {
    const { pairs } = PluginEnvironment.from({
      pairs: LOGIN,
      toolchainFolder: FOLDER,
    });

    expect(pairs.HOME).toBe("/h");
    expect(pairs.PATH).toBe("/t/commands:/usr/bin:/bin");
  });

  it("leaves the pairs unchanged with no toolchain folder", () => {
    expect(
      PluginEnvironment.from({ pairs: LOGIN, toolchainFolder: null }).pairs,
    ).toEqual(LOGIN);
  });

  it.each([
    ["empty", { PATH: "" }],
    ["absent", {}],
  ])("uses the folder alone when the login PATH is %s", (_name, pairs) => {
    expect(
      PluginEnvironment.from({ pairs, toolchainFolder: FOLDER }).pairs.PATH,
    ).toBe(FOLDER);
  });

  it("never carries the folder as a pair", () => {
    const { pairs } = PluginEnvironment.from({
      pairs: { ...LOGIN, RECOGNIZER_TOOLCHAIN_COMMANDS: FOLDER },
      toolchainFolder: FOLDER,
    });

    expect(pairs.HOME).toBe("/h");
    expect(Object.keys(pairs)).not.toContain("RECOGNIZER_TOOLCHAIN_COMMANDS");
  });
});
