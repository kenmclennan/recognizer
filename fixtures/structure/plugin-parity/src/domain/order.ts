import { save } from "../adapters/store";

export function place(): string {
  return save("order");
}
