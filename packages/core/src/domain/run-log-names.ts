export const RUN_LOG_KEEP = 50;

const NAME = /^\d{8}T\d{9}Z-(scan|sense|describe|measure|setup)\.json$/;
const ID = /^\d{8}T\d{9}Z-(scan|sense|describe|measure)$/;

export function isRunFileName(name: string): boolean {
  return NAME.test(name);
}

export function isRunId(id: string): boolean {
  return ID.test(id);
}

export function runFileName(epoch: number, kind: string): string {
  const text = new Date(epoch)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(".", "");

  return `${text}-${kind}.json`;
}

export function placedFileName(
  existing: ReadonlySet<string>,
  startedAt: number,
  kind: string,
): string {
  let epoch = startedAt;

  while (existing.has(runFileName(epoch, kind))) {
    epoch += 1;
  }

  return runFileName(epoch, kind);
}

export function expiredFileNames(names: readonly string[]): string[] {
  const records = names.filter(isRunFileName).sort();

  return records.slice(0, Math.max(0, records.length - RUN_LOG_KEEP));
}

export function runIdOfFileName(name: string): string {
  return name.endsWith(".json") ? name.slice(0, -".json".length) : name;
}
