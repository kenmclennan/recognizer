import { bounce } from "./b";

export function ping(count: number): number {
  return count > 0 ? bounce(count - 1) : 0;
}
