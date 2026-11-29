import type { View, ViewFields } from "@recognizer/core";
import { parseViewFile, serialiseView } from "./view-file";

export type ParsedView =
  | { ok: true; view: View; warnings: string[] }
  | { ok: false; reason: string };

export interface VisualisationPort {
  parse(text: string): Promise<ParsedView>;
  serialise(view: ViewFields): Promise<string>;
}

export const inertVisualisation: VisualisationPort = {
  parse: (text) => Promise.resolve(parseViewFile(text)),
  serialise: (view) => Promise.resolve(serialiseView(view)),
};
