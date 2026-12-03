export type EventValidator = (value: unknown) => boolean;

export const EVENT_PREFIX = "recognizer-event ";

export type PluginEvent =
  | {
      readonly event: "start";
      readonly total: number;
      readonly unit: string;
      readonly queued?: number;
      readonly not_measured?: {
        readonly reused: number;
        readonly no_covered_site: number;
        readonly out_of_scope: number;
      };
    }
  | {
      readonly event: "progress";
      readonly done: number;
      readonly total: number;
      readonly unit: string;
      readonly step?: string;
    }
  | { readonly event: "note"; readonly text: string }
  | {
      readonly event: "diagnosis";
      readonly code: string;
      readonly text: string;
      readonly fix?: string;
    }
  | {
      readonly event: "stage";
      readonly name: string;
      readonly index: number;
      readonly of: number;
    }
  | { readonly event: "estimate"; readonly remaining_ms: number | null }
  | {
      readonly event: "result";
      readonly findings?: Record<string, unknown>[];
      readonly overlay?: Record<string, Record<string, number | boolean>>;
    }
  | ({
      readonly event: "settled";
      readonly modified: boolean;
      readonly settings: Record<string, unknown>;
    } & Record<string, unknown>);

export type ParsedLine =
  | { readonly kind: "event"; readonly event: PluginEvent }
  | { readonly kind: "invalid" }
  | { readonly kind: "text" };

export interface SuiteDuration {
  readonly name: string;
  readonly duration_ms: number;
}
