import type { NodeKind } from "./node-kind.value-object.js";

export class ListedValue {
  private constructor(private readonly rendered: string) {}

  static ofScalar(value: unknown): ListedValue {
    return new ListedValue(String(value ?? ""));
  }

  static ofItem(item: {
    kind: NodeKind;
    value?: unknown;
    json?: () => string;
  }): ListedValue {
    if (item.kind === "scalar") {
      return new ListedValue(String(item.value));
    }

    if (item.kind === "section") {
      return new ListedValue((item.json as () => string)());
    }

    return new ListedValue(item.kind === "empty" ? "null" : "");
  }

  text(): string {
    return this.rendered;
  }
}
