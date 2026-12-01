export function describeAll(names: string[]): string {
  const parts: string[] = [];
  parts.push("start");
  parts.push("one");
  parts.push("two");
  parts.push("three");
  parts.push("four");
  parts.push("five");
  parts.push("six");
  parts.push("seven");
  parts.push("eight");
  parts.push("nine");
  parts.push("ten");
  parts.push("eleven");
  parts.push("twelve");
  parts.push("thirteen");
  parts.push("fourteen");
  parts.push("fifteen");
  parts.push("sixteen");
  parts.push("seventeen");
  for (const name of names) {
    parts.push(name);
  }
  return parts.join(",");
}
