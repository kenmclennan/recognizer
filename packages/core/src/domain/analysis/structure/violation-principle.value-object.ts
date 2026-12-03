import type { ViolatedRule } from "../policy-rule.value-object.js";

export class ViolationPrinciple {
  constructor(private readonly rules: readonly ViolatedRule[]) {}

  name(): string {
    return this.rules.some((rule) => rule.type === "level")
      ? "dependency-inversion-principle"
      : "repository-policy";
  }
}
