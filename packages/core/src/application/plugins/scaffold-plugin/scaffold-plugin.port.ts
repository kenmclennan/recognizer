export interface ScaffoldPluginRequest {
  readonly kind: string | undefined;
  readonly language: string | undefined;
  readonly name: string | undefined;
  readonly folder: string;
}

export type ScaffoldPluginResult =
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "done"; readonly text: string };

export interface ScaffoldPlugin {
  scaffold(request: ScaffoldPluginRequest): ScaffoldPluginResult;
}
