import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { InputError } from "../src/errors.js";
import { runSetup } from "../src/setup-command.js";
import { capture } from "./helpers.js";

async function messagesOf(file: string): Promise<string[]> {
  try {
    await runSetup(["survey", ".", "--scan", file], capture().io);
  } catch (error) {
    expect(error).toBeInstanceOf(InputError);

    return (error as InputError).messages;
  }

  return [];
}

describe("setup --scan input", () => {
  it("names an unreadable scan file", async () => {
    const file = join(makeTempDir("recognizer-setup-scan-"), "missing.json");
    const messages = await messagesOf(file);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(`cannot read --scan file ${file}: `);
  });

  it("names a scan file that is not JSON", async () => {
    const file = join(makeTempDir("recognizer-setup-scan-"), "scan.json");

    writeFileSync(file, "{");

    const messages = await messagesOf(file);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(`--scan file ${file} is not JSON: `);
  });
});
