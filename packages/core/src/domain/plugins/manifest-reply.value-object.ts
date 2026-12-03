import type {
  Manifest,
  ManifestRead,
  ManifestReader,
  ManifestRun,
} from "./plugin-manifest.value-object.js";

export class ManifestReply {
  constructor(
    private readonly command: string,
    private readonly run: ManifestRun,
  ) {}

  read(reader: ManifestReader): ManifestRead {
    if (!this.run.started) {
      return { ok: false, reason: `${this.command} could not be started` };
    }

    if (this.run.timedOut === true) {
      return { ok: false, reason: `${this.command} manifest timed out` };
    }

    if (this.run.status !== 0) {
      return {
        ok: false,
        reason: `${this.command} manifest exited ${this.run.status ?? "without a status"}`,
      };
    }

    const parsed = reader.parse(this.run.stdout);

    if (!parsed.parsed) {
      return {
        ok: false,
        reason: `${this.command} manifest did not print JSON`,
      };
    }

    const problem = reader.manifest(parsed.document);

    return problem === null
      ? { ok: true, manifest: parsed.document as Manifest }
      : { ok: false, reason: `${this.command} manifest: ${problem}` };
  }
}
