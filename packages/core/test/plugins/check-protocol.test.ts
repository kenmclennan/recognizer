import { describe, expect, it } from "vitest";
import { type Manifest, ManifestChecks } from "../../src/index.js";

const manifest = (protocol: number, granularity: string): Manifest =>
  ({
    kind: "sensor",
    name: "mine",
    install: "get mine",
    protocol,
    metrics: [{ name: "folder_modules", granularity }],
  }) as unknown as Manifest;

const check = (value: Manifest) =>
  new ManifestChecks({ manifest: value, current: 6 } as never).protocol();

describe("ManifestChecks.protocol with folder granularity", () => {
  it("fails protocol 5 with a folder metric", () => {
    expect(check(manifest(5, "folder"))).toEqual({
      name: "protocol",
      status: "fail",
      reason:
        "folder_modules declares folder granularity, which needs protocol 6",
    });
  });

  it("passes protocol 6 with a folder metric", () => {
    expect(check(manifest(6, "folder"))).toEqual({
      name: "protocol",
      status: "ok",
    });
  });

  it("keeps a warning for protocol 5 without a folder metric", () => {
    expect(check(manifest(5, "module")).status).toBe("warn");
  });
});
