import type { ScanEvent } from "./scan-event.event.js";

export interface ScanSink {
  readonly stopped: boolean;
  emit(event: ScanEvent): void;
  readonly say: (stream: "stdout" | "stderr", text: string) => void;
  human(stream: "stdout" | "stderr", text: string): void;
  flush(): Promise<void>;
}
