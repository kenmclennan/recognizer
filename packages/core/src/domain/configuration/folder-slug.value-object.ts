export class FolderSlug {
  private constructor(private readonly name: string) {}

  static of(name: string): FolderSlug {
    return new FolderSlug(name);
  }

  text(): string {
    const slug = this.name.replace(/[^A-Za-z0-9._-]/g, "-");

    return slug.startsWith(".") ? `-${slug.slice(1)}` : slug;
  }
}
