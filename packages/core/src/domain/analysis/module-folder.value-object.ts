export class ModuleFolder {
  private constructor(readonly id: string) {}

  static of(moduleId: string): ModuleFolder {
    const at = moduleId.lastIndexOf("/");

    return new ModuleFolder(at < 0 ? "." : moduleId.slice(0, at));
  }
}
