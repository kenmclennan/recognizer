import { isAbsolute } from "node:path";
import {
  InstalledScannerReads,
  type PluginFacts,
  type ScannerQueries,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { manifestPorts } from "../../manifest-ports.js";

const held = new WeakMap<Io, { key: string; reads: InstalledScannerReads }>();

const MISSING_STAMP = "0:0";

export class InstalledScannerManifests
  implements Pick<ScannerQueries, "installedReads" | "pluginFacts">
{
  constructor(private readonly io: Io) {}

  pluginFacts(): PluginFacts {
    return manifestPorts(this.io).validators.facts;
  }

  installedReads(): InstalledScannerReads {
    const ports = manifestPorts(this.io);
    const registered = ports.registrations
      .entries()
      .plugins.filter((entry) => entry.kind === "scanner");
    const stamps = registered.map((entry) =>
      isAbsolute(entry.command[0] ?? "")
        ? this.io.stamp(entry.command[0] as string)
        : "",
    );
    const key = JSON.stringify(
      registered.map((entry, index) => [
        entry.name,
        entry.command,
        entry.manifest,
        entry.source,
        stamps[index],
      ]),
    );
    const current = held.get(this.io);

    if (registered.length > 0 && current?.key === key) {
      return current.reads;
    }

    const reads = InstalledScannerReads.read(registered, (words) =>
      ports.manifests.readCommand(words),
    );
    const cacheable =
      registered.length > 0 &&
      reads.allReadable() &&
      !stamps.includes(MISSING_STAMP);

    if (cacheable) {
      held.set(this.io, { key, reads });
    } else {
      held.delete(this.io);
    }

    return reads;
  }
}
