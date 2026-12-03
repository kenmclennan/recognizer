import type {
  Manifest,
  ManifestRead,
  PluginLimits,
  ProcessControl,
} from "../../src/index.js";

export class FakePluginLimits implements PluginLimits {
  readonly graceMs = 0;

  readOf(): ManifestRead {
    return { ok: false, reason: "no manifest" };
  }

  readCommandOf(): ManifestRead {
    return { ok: false, reason: "no manifest" };
  }

  manifestOf(): Manifest | null {
    return null;
  }

  limitMs(): number | undefined {
    return undefined;
  }

  nameOf(_prefix: string[] | null, fallback: string): string {
    return fallback;
  }
}

export class FakeProcess implements ProcessControl {
  stops = 0;
  private readonly releases: (() => void)[] = [];

  limits(): PluginLimits {
    return new FakePluginLimits();
  }

  onStop(release: () => void): void {
    this.releases.push(release);
  }

  stopAll(): Promise<void> {
    this.stops += 1;

    for (const release of this.releases.splice(0)) {
      release();
    }

    return Promise.resolve();
  }
}
