import type {
  FieldRoles,
  GrammarRule,
  NodeNameRule,
  VocabularyRule,
} from "./grammar-rule.value-object.js";
import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";

export type FieldNames = {
  readonly [R in keyof Required<FieldRoles>]: string | null;
};

export class Vocabulary {
  private static readonly NO_FIELDS: FieldNames = {
    name: null,
    body: null,
    expression_body: null,
    parameters: null,
    parameter_pattern: null,
    arguments: null,
    callee: null,
    operator: null,
    assigned_value: null,
    bound_value: null,
    initialiser_list: null,
    initialiser_value: null,
  };

  private static readonly EMPTY: VocabularyRule = {};

  private static readonly compiled = new WeakMap<object, Vocabulary>();

  readonly fields: FieldNames;
  readonly assignmentOperators: ReadonlySet<string>;
  readonly commentMarkers: readonly string[];
  readonly literalTypes: ReadonlySet<string>;
  readonly literalSuffixes: readonly string[];
  readonly callTypes: ReadonlySet<string>;
  readonly identifierTypes: ReadonlySet<string>;
  readonly identifierSuffixes: readonly string[];
  readonly memberFields: ReadonlyMap<string, string | null>;
  readonly blockTypes: ReadonlySet<string>;
  readonly returnTypes: ReadonlySet<string>;
  readonly jumpTypes: ReadonlySet<string>;
  readonly returnKeywords: readonly string[];
  readonly assignmentTypes: ReadonlySet<string>;
  readonly positionalAssignmentTypes: ReadonlySet<string>;
  readonly memberTypes: ReadonlySet<string>;
  readonly subscriptTypes: ReadonlySet<string>;
  readonly identifierLeafTypes: ReadonlySet<string>;
  readonly selfTypes: ReadonlySet<string>;
  readonly selfTexts: ReadonlySet<string>;
  readonly shorthandInitialiserTypes: ReadonlySet<string>;
  readonly fieldInitialiserTypes: ReadonlySet<string>;
  readonly structLiteralTypes: ReadonlySet<string>;
  readonly plainNameTypes: ReadonlySet<string>;
  readonly expressionStatementTypes: ReadonlySet<string>;
  readonly docstringStringTypes: ReadonlySet<string>;
  readonly argumentWrapperTypes: ReadonlySet<string>;
  readonly argumentListTypes: ReadonlySet<string>;
  readonly callSuffixTypes: ReadonlySet<string>;
  readonly subscriptArgumentListTypes: ReadonlySet<string>;
  readonly parameterListTypes: ReadonlySet<string>;
  readonly expressionBodiedTypes: ReadonlySet<string>;
  readonly expressionBodyTypes: ReadonlySet<string>;
  readonly functionBodyTypes: ReadonlySet<string>;
  readonly nameLeafTypes: ReadonlySet<string>;
  readonly bindingDeclaratorTypes: ReadonlySet<string>;
  readonly bindingNameTypes: ReadonlySet<string>;
  readonly operatorNodeTypes: ReadonlySet<string>;
  readonly nodeNames: ReadonlyMap<string, NodeNameRule>;
  readonly calleeTypes: ReadonlySet<string>;

  constructor(rule: VocabularyRule) {
    const setOf = (values: readonly string[] | undefined) =>
      new Set(values ?? []);

    this.fields = this.fieldsOf(rule.fields);
    this.assignmentOperators = setOf(rule.assignment_operators);
    this.commentMarkers = rule.comment_markers ?? [];
    this.literalTypes = setOf(rule.literal_types);
    this.literalSuffixes = rule.literal_suffixes ?? [];
    this.callTypes = setOf(rule.call_types);
    this.identifierTypes = setOf(rule.identifier_types);
    this.identifierSuffixes = rule.identifier_suffixes ?? [];
    this.memberFields = new Map(
      (rule.member_fields ?? []).map((entry) => [
        entry.type,
        entry.field ?? null,
      ]),
    );
    this.blockTypes = setOf(rule.block_types);
    this.returnTypes = setOf(rule.return_types);
    this.jumpTypes = setOf(rule.jump_types);
    this.returnKeywords = rule.return_keywords ?? [];
    this.assignmentTypes = setOf(rule.assignment_types);
    this.positionalAssignmentTypes = setOf(rule.positional_assignment_types);
    this.memberTypes = setOf(rule.member_types);
    this.subscriptTypes = setOf(rule.subscript_types);
    this.identifierLeafTypes = setOf(rule.identifier_leaf_types);
    this.selfTypes = setOf(rule.self_types);
    this.selfTexts = setOf(rule.self_texts);
    this.shorthandInitialiserTypes = setOf(rule.shorthand_initialiser_types);
    this.fieldInitialiserTypes = setOf(rule.field_initialiser_types);
    this.structLiteralTypes = setOf(rule.struct_literal_types);
    this.plainNameTypes = setOf(rule.plain_name_types);
    this.expressionStatementTypes = setOf(rule.expression_statement_types);
    this.docstringStringTypes = setOf(rule.docstring_string_types);
    this.argumentWrapperTypes = setOf(rule.argument_wrapper_types);
    this.argumentListTypes = setOf(rule.argument_list_types);
    this.callSuffixTypes = setOf(rule.call_suffix_types);
    this.subscriptArgumentListTypes = setOf(rule.subscript_argument_list_types);
    this.parameterListTypes = setOf(rule.parameter_list_types);
    this.expressionBodiedTypes = setOf(rule.expression_bodied_types);
    this.expressionBodyTypes = setOf(rule.expression_body_types);
    this.functionBodyTypes = setOf(rule.function_body_types);
    this.nameLeafTypes = setOf(rule.name_leaf_types);
    this.bindingDeclaratorTypes = setOf(rule.binding_declarator_types);
    this.bindingNameTypes = setOf(rule.binding_name_types);
    this.operatorNodeTypes = setOf(rule.operator_node_types);
    this.nodeNames = new Map(
      (rule.node_names ?? []).map((entry) => [entry.type, entry]),
    );
    this.calleeTypes = new Set([
      ...this.memberTypes,
      ...this.subscriptTypes,
      ...this.plainNameTypes,
    ]);
  }

  static of(rule: GrammarRule): Vocabulary {
    const key = rule.vocabulary ?? rule;
    let found = Vocabulary.compiled.get(key);

    if (found === undefined) {
      found = new Vocabulary(rule.vocabulary ?? Vocabulary.EMPTY);
      Vocabulary.compiled.set(key, found);
    }

    return found;
  }

  child(node: SyntaxNode, field: string | null): SyntaxNode | null {
    return new Subtree(node).field(field);
  }

  isComment(nodeType: string): boolean {
    return this.commentMarkers.some((marker) => nodeType.includes(marker));
  }

  isLiteral(nodeType: string): boolean {
    return (
      this.literalSuffixes.some((suffix) => nodeType.endsWith(suffix)) ||
      this.literalTypes.has(nodeType)
    );
  }

  isIdentifier(node: SyntaxNode): boolean {
    return (
      node.childCount === 0 &&
      (this.identifierTypes.has(node.type) ||
        this.identifierSuffixes.some((suffix) => node.type.endsWith(suffix)))
    );
  }

  isSelf(node: SyntaxNode): boolean {
    return this.selfTypes.has(node.type) || this.selfTexts.has(node.text);
  }

  nameOf(node: SyntaxNode): string | null {
    const named = this.child(node, this.fields.name);

    if (named !== null) {
      return named.text;
    }

    const rule = this.nodeNames.get(node.type);

    if (rule?.name_field !== undefined) {
      const field = node.childForFieldName(rule.name_field);

      if (field === null) {
        return null;
      }

      return rule.strip_after === undefined
        ? field.text
        : (field.text.split(rule.strip_after)[0] as string);
    }

    if (rule?.literal !== undefined) {
      return rule.literal;
    }

    const leaf = new Subtree(node)
      .children()
      .find((child) => this.nameLeafTypes.has(child.type));

    if (leaf !== undefined) {
      return leaf.text;
    }

    return rule?.default ?? null;
  }

  boundName(node: SyntaxNode): string | null {
    const parent = node.parent;

    if (parent === null || !this.bindingDeclaratorTypes.has(parent.type)) {
      return null;
    }

    const value = this.child(parent, this.fields.bound_value);
    const name = this.child(parent, this.fields.name);

    if (
      value === null ||
      value.id !== node.id ||
      name === null ||
      !this.bindingNameTypes.has(name.type)
    ) {
      return null;
    }

    return name.text;
  }

  bodyOf(fn: SyntaxNode): SyntaxNode | null {
    let body = this.child(fn, this.fields.body);

    if (body === null && this.expressionBodiedTypes.has(fn.type)) {
      const value = this.child(fn, this.fields.expression_body);

      body =
        value !== null && this.expressionBodyTypes.has(value.type)
          ? value
          : null;
    }

    return (
      body ??
      new Subtree(fn)
        .children()
        .find((c) => this.functionBodyTypes.has(c.type)) ??
      null
    );
  }

  private fieldsOf(fields: FieldRoles | undefined): FieldNames {
    const published = Object.entries(fields ?? {}).filter(
      ([, value]) => value !== undefined,
    );

    return { ...Vocabulary.NO_FIELDS, ...Object.fromEntries(published) };
  }
}
