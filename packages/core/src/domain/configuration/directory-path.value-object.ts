export class DirectoryPath {
  private constructor(private readonly text: string) {}

  static of(text: string): DirectoryPath {
    return new DirectoryPath(text);
  }

  normalized(): string {
    const absolute = this.text.startsWith("/");
    const parts: string[] = [];

    for (const part of this.text.split("/")) {
      if (part === "" || part === ".") {
        continue;
      }

      if (part === "..") {
        if (parts.length > 0 && parts[parts.length - 1] !== "..") {
          parts.pop();
        } else if (!absolute) {
          parts.push("..");
        }
      } else {
        parts.push(part);
      }
    }

    let normalized = parts.join("/");

    if (absolute) {
      normalized = `/${normalized}`;
    }

    if (normalized === "") {
      normalized = absolute ? "/" : ".";
    }

    return this.text.endsWith("/") && normalized !== "/"
      ? `${normalized}/`
      : normalized;
  }
}
