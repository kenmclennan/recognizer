import { describe, expect, it } from "vitest";
import { appConfigDir } from "../src/app-settings.js";
import { type Io, nodeIo } from "../src/cli.js";

function ioFor(directory: string, home = "/home/someone"): Io {
  return {
    ...nodeIo(),
    env: (name) =>
      name === "RECOGNIZER_APP_CONFIG_DIR"
        ? directory
        : name === "HOME"
          ? home
          : undefined,
  };
}

describe("appConfigDir", () => {
  it("is the override when set and the application support folder otherwise", () => {
    expect(appConfigDir(ioFor("/somewhere"))).toBe("/somewhere");
    expect(
      appConfigDir({
        ...nodeIo(),
        env: (name) => (name === "HOME" ? "/h" : ""),
      }),
    ).toBe("/h/Library/Application Support/com.kenmclennan.recognizer");
  });
});
