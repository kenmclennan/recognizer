export type Grammar = string;

export interface FunctionNameRule {
  readonly type: string;
  readonly requires_field?: string;
  readonly requires_field_type?: string;
  readonly name_field?: string;
  readonly literal?: string;
  readonly prefix?: string;
}

export interface SpanRule {
  readonly scope_calls: readonly string[];
  readonly statements_type: string;
  readonly call_type: string;
  readonly callee_name_type: string;
  readonly navigation_type: string;
  readonly navigation_suffix_type: string;
  readonly call_suffix_type: string;
  readonly lambda_argument_type: string;
  readonly lambda_type: string;
  readonly jump_type: string;
  readonly jump_returns: readonly string[];
  readonly label_type: string;
  readonly function_body_type: string;
  readonly object_literal_type: string;
  readonly object_body_type: string;
}

export interface MemberField {
  readonly type: string;
  readonly field?: string;
}

export interface NodeNameRule {
  readonly type: string;
  readonly name_field?: string;
  readonly strip_after?: string;
  readonly literal?: string;
  readonly default?: string;
}

export interface FieldRoles {
  readonly name?: string;
  readonly body?: string;
  readonly expression_body?: string;
  readonly parameters?: string;
  readonly parameter_pattern?: string;
  readonly arguments?: string;
  readonly callee?: string;
  readonly operator?: string;
  readonly assigned_value?: string;
  readonly bound_value?: string;
  readonly initialiser_list?: string;
  readonly initialiser_value?: string;
}

export interface VocabularyRule {
  readonly comment_markers?: readonly string[];
  readonly literal_types?: readonly string[];
  readonly literal_suffixes?: readonly string[];
  readonly call_types?: readonly string[];
  readonly identifier_types?: readonly string[];
  readonly identifier_suffixes?: readonly string[];
  readonly member_fields?: readonly MemberField[];
  readonly block_types?: readonly string[];
  readonly return_types?: readonly string[];
  readonly jump_types?: readonly string[];
  readonly return_keywords?: readonly string[];
  readonly assignment_types?: readonly string[];
  readonly positional_assignment_types?: readonly string[];
  readonly member_types?: readonly string[];
  readonly subscript_types?: readonly string[];
  readonly identifier_leaf_types?: readonly string[];
  readonly self_types?: readonly string[];
  readonly self_texts?: readonly string[];
  readonly shorthand_initialiser_types?: readonly string[];
  readonly field_initialiser_types?: readonly string[];
  readonly struct_literal_types?: readonly string[];
  readonly plain_name_types?: readonly string[];
  readonly expression_statement_types?: readonly string[];
  readonly docstring_string_types?: readonly string[];
  readonly argument_wrapper_types?: readonly string[];
  readonly argument_list_types?: readonly string[];
  readonly call_suffix_types?: readonly string[];
  readonly subscript_argument_list_types?: readonly string[];
  readonly parameter_list_types?: readonly string[];
  readonly expression_bodied_types?: readonly string[];
  readonly expression_body_types?: readonly string[];
  readonly function_body_types?: readonly string[];
  readonly name_leaf_types?: readonly string[];
  readonly binding_declarator_types?: readonly string[];
  readonly binding_name_types?: readonly string[];
  readonly operator_node_types?: readonly string[];
  readonly node_names?: readonly NodeNameRule[];
  readonly fields?: FieldRoles;
  readonly assignment_operators?: readonly string[];
}

export interface GrammarRule {
  readonly name: Grammar;
  readonly extensions: readonly string[];
  readonly function_types: readonly string[];
  readonly scope_types: readonly string[];
  readonly branch_types: readonly string[];
  readonly boolean_operators: readonly string[];
  readonly bound_function_types: readonly string[];
  readonly function_names: readonly FunctionNameRule[];
  readonly span: SpanRule | null;
  readonly vocabulary: VocabularyRule | null;
}
