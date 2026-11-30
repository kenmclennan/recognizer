export interface CheckpointFacts {
  readonly counts?: { readonly measured: number };
  readonly stopped?: { readonly measured: number };
  readonly partial?: { readonly measured: number };
}

function measuredOf(document: CheckpointFacts): number | null {
  const measured =
    document.counts?.measured ??
    document.stopped?.measured ??
    document.partial?.measured;

  return typeof measured === "number" ? measured : null;
}

export function isCheckpoint(document: CheckpointFacts): boolean {
  return document.partial !== undefined || document.stopped !== undefined;
}

export function checkpointReplaces(
  existing: CheckpointFacts | null,
  incoming: CheckpointFacts,
): boolean {
  if (existing === null || isCheckpoint(existing)) {
    return true;
  }

  const kept = measuredOf(existing);
  const measured = measuredOf(incoming);

  return !(kept !== null && measured !== null && measured < kept);
}

export type Replaces = (
  existing: CheckpointFacts | null,
  incoming: CheckpointFacts,
) => boolean;

export function alwaysReplaces(
  _existing: CheckpointFacts | null,
  _incoming: CheckpointFacts,
): true {
  return true;
}
