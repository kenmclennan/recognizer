import type { Manifest } from "./plugin-manifest.value-object.js";

export type CheckStatus = "ok" | "warn" | "fail";

export interface PluginCheckResult {
  readonly name: string;
  readonly status: CheckStatus;
  readonly reason?: string;
}

export interface PluginCheckReport {
  readonly command: string;
  readonly manifest: Manifest | null;
  readonly results: PluginCheckResult[];
}

export interface PluginCheckOptions {
  readonly repository?: string;
  readonly request?: string;
  readonly graceMs?: number;
}

export class PluginCheck {
  constructor(readonly name: string) {}

  result(status: CheckStatus, reason?: string): PluginCheckResult {
    return reason === undefined
      ? { name: this.name, status }
      : { name: this.name, status, reason };
  }

  ok(): PluginCheckResult {
    return this.result("ok");
  }

  fail(reason: string): PluginCheckResult {
    return this.result("fail", reason);
  }

  needsManifest(): PluginCheckResult {
    return this.fail("there is no valid manifest to judge");
  }

  problems(problems: readonly string[]): PluginCheckResult {
    return problems.length === 0 ? this.ok() : this.fail(problems.join("; "));
  }
}
