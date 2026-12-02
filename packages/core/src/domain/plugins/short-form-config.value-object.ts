import { SensorShortForms } from "./sensor-short-forms.value-object.js";

export class ShortFormConfig {
  private constructor(private readonly document: unknown) {}

  static of(document: unknown): ShortFormConfig {
    return new ShortFormConfig(document);
  }

  expanded(): unknown {
    const document = this.document;

    if (
      typeof document !== "object" ||
      document === null ||
      Array.isArray(document)
    ) {
      return document;
    }

    const record = document as Record<string, unknown>;
    const sensors = SensorShortForms.of(
      record.sensors as Record<string, unknown> | undefined,
    ).expanded();

    return {
      ...record,
      ...(sensors === undefined ? {} : { sensors }),
    };
  }
}
