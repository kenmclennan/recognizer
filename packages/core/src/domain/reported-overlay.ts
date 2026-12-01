export interface MetricDeclaration {
  name: string;
  type: "ratio" | "count" | "number" | "boolean";
  granularity: "module" | "member" | "folder";
  bad: "high" | "low";
}

export interface Overlay {
  overlay_version: 1 | 2;
  commit: string;
  modified: boolean;
  producer: { name: string; version: string };
  metrics: MetricDeclaration[];
  values: Record<string, Record<string, number | boolean>>;
  inputs?: Record<string, string>;
  tests?: string;
}

export interface DeclaredMetric {
  name: string;
  type: "ratio" | "count" | "number" | "boolean";
  granularity: string;
  bad: "high" | "low";
}

export interface AccumulatedOverlay {
  metrics: DeclaredMetric[];
  values: Record<string, Record<string, number | boolean>>;
}
