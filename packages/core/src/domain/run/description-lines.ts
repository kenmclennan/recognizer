export type DescriptionLines =
  | { kind: "unread" }
  | {
      kind: "read";
      at: number | null;
      described: string[];
      stale: string[];
    };

export function describedIn(
  lines: DescriptionLines,
  modules: string[],
): number {
  if (lines.kind === "unread") {
    return 0;
  }

  const described = new Set(lines.described);

  return modules.filter((id) => described.has(id)).length;
}

export function staleIn(
  lines: DescriptionLines,
  scope: string[] | null,
): string[] {
  if (lines.kind === "unread") {
    return [];
  }

  if (scope === null) {
    return lines.stale;
  }

  const stale = new Set(lines.stale);

  return scope.filter((id) => stale.has(id));
}

export function descriptionsAfterEdits(
  lines: DescriptionLines,
  edited: readonly string[],
): DescriptionLines {
  if (lines.kind === "unread" || edited.length === 0) {
    return lines;
  }

  const changed = new Set(edited);
  const stale = new Set(lines.stale);
  const outdated = lines.described.filter(
    (id) => changed.has(id) && !stale.has(id),
  );

  if (outdated.length === 0) {
    return lines;
  }

  return { ...lines, stale: [...lines.stale, ...outdated] };
}
