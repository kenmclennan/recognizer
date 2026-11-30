import type { View } from "@recognizer/core";

export type ParsedView =
  | { ok: true; view: View; warnings: string[] }
  | { ok: false; reason: string };

export interface VisualisationPort {
  parse(text: string): Promise<ParsedView>;
}

export const inertVisualisation: VisualisationPort = {
  parse: async () => ({ ok: false, reason: "no core is connected" }),
};
