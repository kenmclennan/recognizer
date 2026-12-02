import { describe, expect, it } from "vitest";
import { scannerProtocolOutcome, unsupportedMessage } from "../../src/index.js";

const scanner = (protocol: number) => ({
  name: "alpha",
  command: "alpha-scanner",
  manifest: { protocol, install: "install alpha" },
});

describe("scanner protocol outcome", () => {
  it("runs a scanner on the current protocol with no note", () => {
    expect(scannerProtocolOutcome(scanner(7), 7)).toEqual({
      run: true,
      note: null,
    });
  });

  it("runs a scanner on the previous protocol with a note naming its command, protocol and install", () => {
    expect(scannerProtocolOutcome(scanner(6), 7)).toEqual({
      run: true,
      note: "alpha-scanner speaks the previous protocol 6: install install alpha\n",
    });
  });

  it("refuses a scanner two protocols behind with the unsupported message", () => {
    const outcome = scannerProtocolOutcome(scanner(5), 7);

    expect(outcome).toEqual({
      run: false,
      reason: "unsupported-protocol",
      message: unsupportedMessage(
        {
          kind: "scanner",
          name: "alpha",
          manifest: { protocol: 5, install: "install alpha" },
        },
        7,
      ),
    });
    expect(outcome.run === false && outcome.message).toMatch(
      /speaks protocol 5 and recognizer supports protocols 6 and 7: install install alpha$/,
    );
  });

  it("refuses a scanner on a newer protocol", () => {
    expect(scannerProtocolOutcome(scanner(8), 7)).toMatchObject({
      run: false,
      reason: "unsupported-protocol",
    });
  });

  it("refuses protocol 0 when the current protocol is 1, which has no previous", () => {
    expect(scannerProtocolOutcome(scanner(0), 1)).toMatchObject({
      run: false,
    });
  });
});
