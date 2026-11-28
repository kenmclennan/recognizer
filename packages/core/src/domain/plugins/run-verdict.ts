export interface RunVerdict {
  status: "ok" | "warn" | "fail";
  reason?: string;
}
