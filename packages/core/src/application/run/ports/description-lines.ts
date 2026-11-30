import type { DescriptionLines } from "../../../domain/run/description-lines.js";

export interface DescriptionLinesReader {
  read(root: string): DescriptionLines;
}
