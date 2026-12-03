import type { View } from "@recognizer/core";

export type ParsedView =
  | { ok: true; view: View; warnings: string[] }
  | { ok: false; reason: string };

export interface VisualisationPort {
  parse(text: string): Promise<ParsedView>;
}

export class InertVisualisation implements VisualisationPort {
  async parse(): Promise<ParsedView> {
    return { ok: false, reason: "no core is connected" };
  }
}
