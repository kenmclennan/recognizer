export function unreadableFindingsOf(
  stored: ReadonlyArray<{ name: string; status: string }>,
): Set<string> {
  return new Set(
    stored.filter((one) => one.status === "invalid").map((one) => one.name),
  );
}
