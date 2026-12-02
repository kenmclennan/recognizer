import type { CouplingRow } from "@recognizer/core";

export type { CouplingRow };

function figure(value: number | boolean | null): string {
  if (value === null) {
    return "unknown";
  }

  return typeof value === "number" && !Number.isInteger(value)
    ? value.toFixed(2)
    : String(value);
}

function metricsOf(row: CouplingRow): [string, string][] {
  return Object.entries(row)
    .filter(([name]) => name !== "id" && name !== "kind")
    .map(([name, value]) => [name, figure(value as number | boolean | null)]);
}

export function metricsLine(row: CouplingRow): string {
  return metricsOf(row)
    .map(([name, value]) => `${name} ${value}`)
    .join(" · ");
}

export function metricsTable(row: CouplingRow): [string, string][] {
  return metricsOf(row);
}
