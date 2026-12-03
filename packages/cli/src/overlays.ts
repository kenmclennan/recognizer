import {
  type ExpectedOverlay,
  type Overlay,
  OverlayRules,
} from "@recognizer/core";
import validate from "./generated/overlay-validator.js";

export type { MetricDeclaration, Overlay } from "@recognizer/core";

export function validateOverlay(
  value: unknown,
  expected: ExpectedOverlay,
): Overlay {
  if (!validate(value)) {
    const first = validate.errors?.[0];

    throw new Error(
      first === undefined
        ? "overlay is invalid"
        : `overlay${first.instancePath} ${first.message ?? "is invalid"}`,
    );
  }

  return new OverlayRules(expected).admit(value as unknown as Overlay);
}
