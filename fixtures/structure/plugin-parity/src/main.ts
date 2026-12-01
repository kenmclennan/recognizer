import { place } from "./domain/order";
import { total } from "./duplicates";
import { describeAll } from "./long";
import { classify } from "./complex";

export function main(): string {
  return `${place().length} ${total([], 1)} ${describeAll([])} ${classify(1)}`;
}
