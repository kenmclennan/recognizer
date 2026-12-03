export interface Fix {
  readonly text: string;
  readonly command: readonly string[] | null;
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly kind: "repository" | "outside";
}

export interface Gap {
  readonly id: string;
  readonly line: string;
  readonly needs: readonly string[];
  readonly fix: Fix;
}

export interface GapRecord {
  readonly id: string;
  readonly line: string;
  readonly needs: readonly string[];
}

export const NO_COMMIT_FIX =
  "make the first commit (git add the files, then git commit)";

export class OutsideFix implements Fix {
  readonly command = null;
  readonly env = {};
  readonly kind = "outside";

  constructor(
    readonly text: string,
    readonly cwd = "",
  ) {}
}

export class InstallAdvice {
  constructor(
    private readonly lines: Readonly<Record<string, string>> | undefined,
  ) {}

  fixFor(program: string): Fix {
    return new OutsideFix(this.lines?.[program] ?? `install ${program}`);
  }
}
