import { ping } from "./a";

export function bounce(count: number): number {
  return count > 0 ? ping(count - 1) : 0;
}
