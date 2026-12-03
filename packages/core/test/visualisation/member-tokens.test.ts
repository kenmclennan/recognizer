import { describe, expect, it } from "vitest";
import type { Dependency } from "../../src/domain/dependency.js";
import { Member, type MemberFields } from "../../src/domain/member.js";
import {
  Heritage,
  MemberTokens,
  type Token,
} from "../../src/domain/visualisation/member-tokens.value-object.js";

const roles = (tokens: readonly Token[]) =>
  tokens.map((token) => `${token.role}:${token.text}`);

const klass = (extra: Partial<MemberFields> = {}): Member =>
  new Member({
    name: "C",
    kind: "class",
    exported: true,
    ...extra,
  });

const edge = (
  kind: Dependency["kind"],
  member: string,
  to: string,
): Dependency =>
  ({ from: "m", to: "n", kind, member, toMember: to }) as Dependency;

describe("member tokens", () => {
  it("colours a typed and an untyped parameter and the return type", () => {
    const tokens = MemberTokens.ofMethod({
      name: "go",
      line: 1,
      private: false,
      params: [{ name: "a", type: "string" }, { name: "b" }],
      returns: "Order",
    }).tokens;

    expect(roles(tokens)).toEqual([
      "name:go",
      "plain:(",
      "param:a",
      "plain:: ",
      "keyword:string",
      "plain:, ",
      "param:b",
      "plain:)",
      "plain: → ",
      "type:Order",
    ]);
  });

  it("writes a property as name: type and shows tags after a method", () => {
    expect(
      new MemberTokens(
        MemberTokens.ofMethod({
          name: "area",
          line: 1,
          private: false,
          returns: "float",
          tags: ["property"],
        }).tokens,
      ).text(),
    ).toBe("area: float");
    expect(
      new MemberTokens(
        MemberTokens.ofMethod({
          name: "make",
          line: 1,
          private: false,
          params: [],
          tags: ["static", "async"],
        }).tokens,
      ).text(),
    ).toBe("make() static async");
  });

  it("writes a field with and without a type", () => {
    expect(
      new MemberTokens(
        MemberTokens.ofField({
          name: "id",
          line: 1,
          type: "str",
          private: false,
        }).tokens,
      ).text(),
    ).toBe("id: str");
    expect(
      new MemberTokens(
        MemberTokens.ofField({ name: "id", line: 1, private: false }).tokens,
      ).text(),
    ).toBe("id");
  });

  it("writes a constant with a built-in and a plain value", () => {
    const built = MemberTokens.ofMember(
      new Member({
        name: "K",
        kind: "constant",
        exported: true,
        value: "null",
      }),
      [],
    )?.tokens;
    const plain = MemberTokens.ofMember(
      new Member({ name: "K", kind: "constant", exported: true, value: "100" }),
      [],
    )?.tokens;

    expect(roles(built ?? [])).toEqual(["name:K", "plain: = ", "keyword:null"]);
    expect(roles(plain ?? [])).toEqual(["name:K", "plain: = ", "value:100"]);
  });

  it("writes a type alias and gives no head to a member without a kind", () => {
    expect(roles(MemberTokens.ofTypeAlias("T").tokens)).toEqual([
      "keyword:type",
      "plain: ",
      "name:T",
    ]);
    expect(
      MemberTokens.ofMember(new Member({ name: "x", exported: true }), []),
    ).toBeNull();
  });

  it("writes a class with an exception tag and extends", () => {
    const tokens = MemberTokens.ofMember(
      klass({ bases: ["BaseError"] }),
      [],
    )?.tokens;

    expect(new MemberTokens(tokens ?? []).text()).toBe("class C BaseError");
  });

  it("writes an interface as abstract with an implements edge", () => {
    const tokens = MemberTokens.ofMember(
      klass({ kind: "interface", bases: ["A"] }),
      [edge("implements", "C", "A")],
    )?.tokens;

    expect(new MemberTokens(tokens ?? []).text()).toBe(
      "interface C abstract implements A",
    );
  });

  it("writes a class that is only abstract", () => {
    const tokens = MemberTokens.ofMember(klass({ bases: ["ABC"] }), [])?.tokens;

    expect(new MemberTokens(tokens ?? []).text()).toBe("class C abstract");
  });

  it("shows both implements and extends when edges resolve only some bases", () => {
    const heritage = Heritage.of(klass({ bases: ["A", "B"] }), [
      edge("implements", "C", "A"),
    ]);

    expect(heritage.implemented).toEqual(["A"]);
    expect(heritage.inherited).toEqual(["B"]);
    expect(
      new MemberTokens(
        MemberTokens.ofMember(klass({ bases: ["A", "B"] }), [
          edge("implements", "C", "A"),
        ])?.tokens ?? [],
      ).text(),
    ).toBe("class C implements A extends B");
  });

  it("joins tokens into text", () => {
    expect(
      new MemberTokens([
        { text: "a", role: "name" },
        { text: ": ", role: "plain" },
      ]).text(),
    ).toBe("a: ");
  });
});
