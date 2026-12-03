export interface MetricDeclaration {
  readonly name: string;
  readonly type: "ratio" | "count" | "number" | "boolean";
  readonly granularity: "module" | "member" | "folder";
  readonly bad: "high" | "low";
}

export interface Overlay {
  readonly overlay_version: 1 | 2;
  readonly commit: string;
  readonly modified: boolean;
  readonly producer: { name: string; version: string };
  readonly metrics: readonly MetricDeclaration[];
  readonly values: Record<string, Record<string, number | boolean>>;
  readonly inputs?: Record<string, string>;
  readonly tests?: string;
}

export interface DeclaredMetric {
  readonly name: string;
  readonly type: "ratio" | "count" | "number" | "boolean";
  readonly granularity: string;
  readonly bad: "high" | "low";
}

export interface AccumulatedOverlay {
  readonly metrics: readonly DeclaredMetric[];
  readonly values: Record<string, Record<string, number | boolean>>;
}
