import type { Manifest, PluginKind } from "./plugin-manifest.value-object.js";
import { PluginProgram } from "./plugin-program.value-object.js";
import {
  PluginProtocol,
  type ProtocolJudgement,
} from "./plugin-protocol.value-object.js";
import type {
  ScanSchemaJudgement,
  ScanSchemaVersion,
} from "./scan-schema-version.value-object.js";

export const CASK_UPGRADE = "brew upgrade --cask kenmclennan/tap/recognizer";

export interface InstalledPluginFields {
  readonly kind: PluginKind;
  readonly name: string;
  readonly command: string;
  readonly manifest: Manifest;
  readonly judgement: ProtocolJudgement;
  readonly schema: ScanSchemaJudgement;
}

export class InstalledPlugin {
  readonly kind: PluginKind;
  readonly name: string;
  readonly command: string;
  readonly manifest: Manifest;
  readonly judgement: ProtocolJudgement;
  readonly schema: ScanSchemaJudgement;

  constructor(fields: InstalledPluginFields) {
    this.kind = fields.kind;
    this.name = fields.name;
    this.command = fields.command;
    this.manifest = fields.manifest;
    this.judgement = fields.judgement;
    this.schema = fields.schema;
  }

  narrowsByPolicy(): boolean {
    return this.kind === "sensor" && this.manifest.narrowed_by_policy === true;
  }

  programName(): string {
    return new PluginProgram(this.kind, this.name).text();
  }

  unsupportedMessage(
    current: number,
    install: string = this.manifest.install,
  ): string {
    return new PluginProtocol(current).unsupportedMessage(
      this.programName(),
      this.manifest.protocol,
      install,
    );
  }

  scanSchemaMessage(
    version: ScanSchemaVersion,
    install: string = this.manifest.install,
  ): string | null {
    const program = this.programName();
    const declared = this.manifest.scan_schema_version;

    if (this.schema === "newer") {
      return `${program} writes scan schema ${declared} and this recognizer reads ${version.current}: run ${CASK_UPGRADE}`;
    }

    if (this.schema === "broken") {
      const at = version.firstBreakSince(declared ?? 0);

      return `${program} writes scan schema ${declared} and this recognizer cannot read it, because a change at or after ${at} broke older scans: ${install}`;
    }

    return null;
  }
}

export interface UnreadablePlugin {
  readonly command: string;
  readonly reason: string;
}

export interface Discovery {
  readonly plugins: InstalledPlugin[];
  readonly unreadable: UnreadablePlugin[];
}
