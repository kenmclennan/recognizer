import type { ManifestCommandReader } from "./installed-sensors.value-object.js";
import type { Manifest, ManifestRead } from "./plugin-manifest.value-object.js";
import type { RegisteredPlugin } from "./registration.value-object.js";

export interface KnownManifest {
  readonly command: string;
  readonly manifest: Manifest;
}

export class InstalledScannerReads {
  private constructor(
    readonly registered: readonly RegisteredPlugin[],
    private readonly reads: ReadonlyMap<string, ManifestRead>,
  ) {}

  static read(
    registered: readonly RegisteredPlugin[],
    reader: ManifestCommandReader,
  ): InstalledScannerReads {
    const scanners = registered.filter((entry) => entry.kind === "scanner");

    return new InstalledScannerReads(
      scanners,
      new Map(
        scanners.map((entry) => [
          InstalledScannerReads.keyOf(entry.manifest),
          reader([...entry.manifest]),
        ]),
      ),
    );
  }

  reader(): ManifestCommandReader {
    return (command) =>
      this.reads.get(InstalledScannerReads.keyOf(command)) ?? {
        ok: false,
        reason: `${command.join(" ")} manifest was not read`,
      };
  }

  allReadable(): boolean {
    return [...this.reads.values()].every((read) => read.ok);
  }

  known(): KnownManifest[] {
    return this.registered.flatMap((entry) => {
      const read = this.reads.get(InstalledScannerReads.keyOf(entry.manifest));

      return read?.ok === true
        ? [{ command: entry.command.join(" "), manifest: read.manifest }]
        : [];
    });
  }

  private static keyOf(command: readonly string[]): string {
    return JSON.stringify(command);
  }
}
