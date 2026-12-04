import { LONG_FUNCTION } from "../function-length.js";

export interface PublishedLimitCell {
  readonly metric: string;
  readonly direction: "above" | "below";
  readonly value: number | null;
  readonly tone: "amber" | "red";
}

export interface PublishedLimits {
  readonly longFunction: number;
  readonly cells: readonly PublishedLimitCell[];
}

export interface LimitSource {
  readonly settings: readonly unknown[];
  readonly values: Readonly<Record<string, unknown>>;
}

interface LimitSetting {
  readonly key: string;
  readonly default?: unknown;
  readonly defaults?: Readonly<Record<string, unknown>>;
  readonly switch?: { readonly key?: string };
  readonly limit: {
    readonly metric: string;
    readonly direction: "above" | "below";
    readonly severity?: string;
  };
}

const LENGTH_METRIC = "function_length";

const PLACEHOLDER = /<[a-z][a-z0-9_]*>/;

export class PublishedLimitRules {
  private constructor(private readonly sources: readonly LimitSource[]) {}

  static of(sources: readonly LimitSource[]): PublishedLimitRules {
    return new PublishedLimitRules(sources);
  }

  limits(): PublishedLimits {
    const cells = this.sources.flatMap((source) =>
      new SensorLimits(source).cells(),
    );
    const length = cells.find((cell) => cell.metric === LENGTH_METRIC)?.value;

    return {
      longFunction: length ?? LONG_FUNCTION,
      cells,
    };
  }
}

class SensorLimits {
  constructor(private readonly source: LimitSource) {}

  cells(): PublishedLimitCell[] {
    return this.limitSettings().flatMap((setting) =>
      this.metricsOf(setting).map((metric) => this.cell(setting, metric)),
    );
  }

  private limitSettings(): LimitSetting[] {
    return this.source.settings.filter(
      (setting): setting is LimitSetting =>
        this.isRecord(setting) &&
        typeof setting.key === "string" &&
        this.isRecord(setting.limit) &&
        typeof setting.limit.metric === "string" &&
        (setting.limit.direction === "above" ||
          setting.limit.direction === "below"),
    );
  }

  private metricsOf(setting: LimitSetting): string[] {
    return PLACEHOLDER.test(setting.limit.metric)
      ? Object.keys(setting.defaults ?? {})
      : [setting.limit.metric];
  }

  private cell(setting: LimitSetting, metric: string): PublishedLimitCell {
    const path = this.pathOf(setting.key, metric);
    const configured = this.at(path);
    const fallback = setting.default ?? setting.defaults?.[metric];
    const value = this.isNumber(configured) ? configured : fallback;
    const off =
      this.switchedOff(path) ||
      (setting.switch?.key !== undefined &&
        this.at(this.pathOf(setting.switch.key, metric)) === false);

    return {
      metric,
      direction: setting.limit.direction,
      value: off || !this.isNumber(value) ? null : value,
      tone: this.severityOf(setting, metric) === "violation" ? "red" : "amber",
    };
  }

  private severityOf(setting: LimitSetting, metric: string): unknown {
    const key = setting.limit.severity;

    if (key === undefined) {
      return undefined;
    }

    const declared = this.source.settings.find(
      (one) => this.isRecord(one) && one.key === key,
    ) as { default?: unknown; defaults?: Record<string, unknown> } | undefined;

    return (
      this.at(this.pathOf(key, metric)) ??
      declared?.default ??
      declared?.defaults?.[metric]
    );
  }

  private switchedOff(path: readonly string[]): boolean {
    for (let length = 1; length <= path.length; length += 1) {
      const value = this.at(path.slice(0, length));

      if (value === false || value === "off") {
        return true;
      }
    }

    return false;
  }

  private pathOf(key: string, metric: string): string[] {
    return key.replace(PLACEHOLDER, metric).split(".");
  }

  private at(path: readonly string[]): unknown {
    let node: unknown = this.source.values;

    for (const step of path) {
      if (!this.isRecord(node) || !(step in node)) {
        return undefined;
      }

      node = node[step];
    }

    return node;
  }

  private isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}
