import type { Dependency } from "../dependency.js";
import type { Field, Member, Method, Parameter } from "../member.js";

type MemberTag = NonNullable<Member["tags"]>[number];

export type TokenRole =
  | "keyword"
  | "name"
  | "type"
  | "param"
  | "value"
  | "plain";

export type Token = { readonly text: string; readonly role: TokenRole };

type Callable = {
  readonly name: string;
  readonly params?: readonly Parameter[];
  readonly returns?: string;
  readonly tags?: readonly MemberTag[];
};

export class Heritage {
  private static readonly NEVER_SHOWN_BASES = new Set([
    "ABC",
    "Protocol",
    "object",
  ]);
  private static readonly ABSTRACT_BASES = new Set(["ABC", "Protocol"]);
  private static readonly EXCEPTION = /(Exception|Error)$/;

  constructor(
    readonly tags: string[],
    readonly implemented: string[],
    readonly inherited: string[],
  ) {}

  static of(member: Member, edges: readonly Dependency[]): Heritage {
    const bases = member.bases ?? [];
    const resolved = (base: string, kind: Dependency["kind"]) =>
      edges.some(
        (edge) =>
          edge.kind === kind &&
          edge.member === member.name &&
          edge.toMember === base,
      );
    const isResolved = (base: string) =>
      resolved(base, "implements") || resolved(base, "inherits");
    const exceptions = bases.filter(
      (base) => Heritage.EXCEPTION.test(base) && !isResolved(base),
    );
    const abstract =
      member.kind === "interface" ||
      bases.some((base) => Heritage.ABSTRACT_BASES.has(base));
    const implemented = bases.filter((base) => resolved(base, "implements"));
    const inherited = bases.filter(
      (base) =>
        !resolved(base, "implements") &&
        (resolved(base, "inherits") ||
          (!exceptions.includes(base) &&
            !Heritage.NEVER_SHOWN_BASES.has(base))),
    );
    const scanned: readonly string[] = member.tags ?? [];
    const tags = [
      ...new Set([
        ...scanned,
        ...exceptions,
        ...(abstract ? ["abstract"] : []),
      ]),
    ];

    return new Heritage(tags, implemented, inherited);
  }
}

export class MemberTokens {
  private static readonly BUILT_IN = new Set([
    "string",
    "number",
    "boolean",
    "void",
    "null",
    "undefined",
    "readonly",
  ]);

  private static readonly SHOWN_TAGS: MemberTag[] = [
    "static",
    "classmethod",
    "abstract",
    "async",
  ];

  private static readonly WORD = /([A-Za-z_$][\w$]*)/;

  constructor(readonly tokens: Token[]) {}

  static ofMember(
    member: Member,
    edges: readonly Dependency[],
  ): MemberTokens | null {
    if (member.kind === "class") {
      return MemberTokens.ofHead(
        "class",
        member.name,
        Heritage.of(member, edges),
      );
    }

    if (member.kind === "interface") {
      return MemberTokens.ofHead(
        "interface",
        member.name,
        Heritage.of(member, edges),
      );
    }

    if (member.kind === "function") {
      return new MemberTokens(MemberTokens.callable(member));
    }

    if (member.kind === "constant") {
      return new MemberTokens(
        member.value === undefined
          ? [MemberTokens.name(member.name)]
          : [
              MemberTokens.name(member.name),
              MemberTokens.plain(" = "),
              MemberTokens.token(
                member.value,
                MemberTokens.BUILT_IN.has(member.value) ? "keyword" : "value",
              ),
            ],
      );
    }

    if (member.kind === "type") {
      return MemberTokens.ofTypeAlias(member.name);
    }

    if (member.kind === "enum") {
      return new MemberTokens([
        MemberTokens.keyword("enum"),
        MemberTokens.plain(" "),
        MemberTokens.name(member.name),
      ]);
    }

    return null;
  }

  static ofMethod(method: Method): MemberTokens {
    return new MemberTokens(MemberTokens.callable(method));
  }

  static ofField(field: Field): MemberTokens {
    return new MemberTokens(
      field.type === undefined
        ? [MemberTokens.name(field.name)]
        : [
            MemberTokens.name(field.name),
            MemberTokens.plain(": "),
            ...MemberTokens.type(field.type),
          ],
    );
  }

  static ofTypeAlias(alias: string): MemberTokens {
    return new MemberTokens([
      MemberTokens.keyword("type"),
      MemberTokens.plain(" "),
      MemberTokens.name(alias),
    ]);
  }

  text(): string {
    return this.tokens.map((token) => token.text).join("");
  }

  private static ofHead(
    keyword: "class" | "interface",
    name: string,
    heritage: Heritage,
  ): MemberTokens {
    return new MemberTokens([
      MemberTokens.keyword(keyword),
      MemberTokens.plain(" "),
      MemberTokens.name(name),
      ...MemberTokens.heritageTokens(heritage),
    ]);
  }

  private static type(text: string): Token[] {
    return text
      .split(MemberTokens.WORD)
      .filter((part) => part !== "")
      .map((part) =>
        MemberTokens.WORD.test(part)
          ? MemberTokens.token(
              part,
              MemberTokens.BUILT_IN.has(part) ? "keyword" : "type",
            )
          : MemberTokens.plain(part),
      );
  }

  private static token(text: string, role: TokenRole): Token {
    return { text, role };
  }

  private static plain(text: string): Token {
    return MemberTokens.token(text, "plain");
  }

  private static keyword(text: string): Token {
    return MemberTokens.token(text, "keyword");
  }

  private static name(text: string): Token {
    return MemberTokens.token(text, "name");
  }

  private static param(param: Parameter): Token[] {
    const head = MemberTokens.token(param.name, "param");

    return param.type === undefined
      ? [head]
      : [head, MemberTokens.plain(": "), ...MemberTokens.type(param.type)];
  }

  private static tagTokens(tags: readonly MemberTag[] | undefined): Token[] {
    return MemberTokens.SHOWN_TAGS.filter((tag) => tags?.includes(tag)).flatMap(
      (tag) => [MemberTokens.plain(" "), MemberTokens.keyword(tag)],
    );
  }

  private static callable(item: Callable): Token[] {
    const head = MemberTokens.name(item.name);

    if (item.tags?.includes("property")) {
      return item.returns === undefined
        ? [head]
        : [head, MemberTokens.plain(": "), ...MemberTokens.type(item.returns)];
    }

    const params =
      item.params === undefined
        ? []
        : [
            MemberTokens.plain("("),
            ...item.params.flatMap((param, index) => [
              ...(index > 0 ? [MemberTokens.plain(", ")] : []),
              ...MemberTokens.param(param),
            ]),
            MemberTokens.plain(")"),
          ];
    const returns =
      item.returns === undefined
        ? []
        : [MemberTokens.plain(" → "), ...MemberTokens.type(item.returns)];

    return [head, ...params, ...returns, ...MemberTokens.tagTokens(item.tags)];
  }

  private static list(items: string[]): Token[] {
    return items.flatMap((item, index) => [
      ...(index > 0 ? [MemberTokens.plain(", ")] : []),
      MemberTokens.name(item),
    ]);
  }

  private static heritageTokens(heritage: Heritage): Token[] {
    return [
      ...heritage.tags.flatMap((tag) => [
        MemberTokens.plain(" "),
        MemberTokens.keyword(tag),
      ]),
      ...(heritage.implemented.length > 0
        ? [
            MemberTokens.plain(" "),
            MemberTokens.keyword("implements"),
            MemberTokens.plain(" "),
            ...MemberTokens.list(heritage.implemented),
          ]
        : []),
      ...(heritage.inherited.length > 0
        ? [
            MemberTokens.plain(" "),
            MemberTokens.keyword("extends"),
            MemberTokens.plain(" "),
            ...MemberTokens.list(heritage.inherited),
          ]
        : []),
    ];
  }
}
