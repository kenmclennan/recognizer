import ts from "typescript";
import { APP, CLI, Lines, SourceTree, SyntaxNode } from "./source-tree.js";

const CORE = "packages/core/src";

const NAMED_EMPTY =
  /^((empty|none|nothing|blank|absent)([A-Z].*)?|(EMPTY|NONE|NOTHING|NO)(_[A-Z0-9_]+)?)$/;

const READ_CALL = /^(read|parse|load|decode|stat)/i;

const EMPTY_COLLECTIONS = new Set(["Map", "Set", "Array"]);

export class NoEmptyAnswerOnFailedCall {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.emptyAnswers(file.tree).map((owner) => `${file.path}: ${owner}`),
        ),
    ).sorted();
  }

  private eachOutsideFunctions(
    node: ts.Node,
    visit: (node: ts.Node) => void,
  ): void {
    ts.forEachChild(node, (child) => {
      if (ts.isFunctionLike(child)) {
        return;
      }

      visit(child);
      this.eachOutsideFunctions(child, visit);
    });
  }

  private callsOut(block: ts.Block): boolean {
    let found = false;

    this.eachOutsideFunctions(block, (node) => {
      if (
        ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          READ_CALL.test(this.finalName(node.expression)))
      ) {
        found = true;
      }
    });

    return found;
  }

  private passesOnError(clause: ts.CatchClause): boolean {
    const binding = clause.variableDeclaration?.name;

    if (binding === undefined || !ts.isIdentifier(binding)) {
      return false;
    }

    let used = false;

    new SyntaxNode(clause.block).each((node) => {
      if (ts.isIdentifier(node) && node.text === binding.text) {
        used = true;
      }
    });

    return used;
  }

  private unwrapped(expression: ts.Expression): ts.Expression {
    let inner = expression;

    while (
      ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isNonNullExpression(inner) ||
      ts.isAwaitExpression(inner)
    ) {
      inner = inner.expression;
    }

    return inner;
  }

  private finalName(expression: ts.Expression): string {
    if (ts.isIdentifier(expression)) {
      return expression.text;
    }

    if (ts.isPropertyAccessExpression(expression)) {
      return expression.name.text;
    }

    return "";
  }

  private isLiteralEmpty(value: ts.Expression): boolean {
    return (
      value.kind === ts.SyntaxKind.NullKeyword ||
      value.kind === ts.SyntaxKind.FalseKeyword ||
      (ts.isIdentifier(value) && value.text === "undefined") ||
      (ts.isObjectLiteralExpression(value) && value.properties.length === 0) ||
      (ts.isArrayLiteralExpression(value) && value.elements.length === 0) ||
      (ts.isStringLiteral(value) && value.text === "") ||
      (ts.isNoSubstitutionTemplateLiteral(value) && value.text === "")
    );
  }

  private isNamedEmpty(value: ts.Expression): boolean {
    if (ts.isIdentifier(value) || ts.isPropertyAccessExpression(value)) {
      return NAMED_EMPTY.test(this.finalName(value));
    }

    if (ts.isCallExpression(value)) {
      return (
        NAMED_EMPTY.test(this.finalName(value.expression)) ||
        this.builtFromEmpties(value.arguments)
      );
    }

    if (ts.isNewExpression(value)) {
      return (
        (EMPTY_COLLECTIONS.has(this.finalName(value.expression)) &&
          (value.arguments?.length ?? 0) === 0) ||
        this.builtFromEmpties(value.arguments ?? ts.factory.createNodeArray())
      );
    }

    return false;
  }

  private builtFromEmpties(values: ts.NodeArray<ts.Expression>): boolean {
    return (
      values.length > 0 &&
      values.every((argument) => this.isEmptyCollection(argument))
    );
  }

  private isEmptyCollection(expression: ts.Expression): boolean {
    const value = this.unwrapped(expression);

    return (
      (this.isLiteralEmpty(value) &&
        value.kind !== ts.SyntaxKind.NullKeyword &&
        value.kind !== ts.SyntaxKind.FalseKeyword &&
        !ts.isIdentifier(value)) ||
      this.isNamedEmpty(value)
    );
  }

  private isPassedThrough(property: ts.ObjectLiteralElementLike): boolean {
    return (
      ts.isShorthandPropertyAssignment(property) ||
      (ts.isPropertyAssignment(property) &&
        ts.isIdentifier(this.unwrapped(property.initializer)) &&
        !this.isEmptyValue(property.initializer))
    );
  }

  private isEmptyProperty(property: ts.ObjectLiteralElementLike): boolean {
    return (
      ts.isPropertyAssignment(property) &&
      this.isEmptyValue(property.initializer)
    );
  }

  private isEmptyCollectionProperty(
    property: ts.ObjectLiteralElementLike,
  ): boolean {
    return (
      ts.isPropertyAssignment(property) &&
      this.isEmptyCollection(property.initializer)
    );
  }

  private isNoChange(value: ts.Expression): boolean {
    if (!ts.isObjectLiteralExpression(value)) {
      return false;
    }

    return (
      value.properties.some((property) =>
        this.isEmptyCollectionProperty(property),
      ) &&
      value.properties.every(
        (property) =>
          this.isEmptyProperty(property) || this.isPassedThrough(property),
      )
    );
  }

  private isEmptyValue(expression: ts.Expression): boolean {
    const value = this.unwrapped(expression);

    return (
      this.isLiteralEmpty(value) ||
      this.isNamedEmpty(value) ||
      this.isNoChange(value)
    );
  }

  private answersEmpty(clause: ts.CatchClause): boolean {
    let empty = false;
    let throws = false;

    this.eachOutsideFunctions(clause.block, (node) => {
      if (ts.isThrowStatement(node)) {
        throws = true;
      }

      if (
        ts.isReturnStatement(node) &&
        node.expression !== undefined &&
        this.isEmptyValue(node.expression)
      ) {
        empty = true;
      }

      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        this.isEmptyValue(node.right)
      ) {
        empty = true;
      }
    });

    return empty && !throws && !this.passesOnError(clause);
  }

  private nameOf(node: ts.Node): string | null {
    if (
      (ts.isMethodDeclaration(node) ||
        ts.isPropertyDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isVariableDeclaration(node) ||
        ts.isPropertyAssignment(node)) &&
      node.name !== undefined
    ) {
      return node.name.getText();
    }

    if (ts.isConstructorDeclaration(node)) {
      return "constructor";
    }

    if (ts.isClassDeclaration(node)) {
      return node.name?.text ?? "default";
    }

    return null;
  }

  private ownerOf(clause: ts.CatchClause): string {
    const names: string[] = [];
    let node: ts.Node | undefined = clause.parent;

    while (node !== undefined && !ts.isSourceFile(node)) {
      const name = this.nameOf(node);

      if (name !== null) {
        names.unshift(name);
      }

      node = node.parent;
    }

    return names.length > 0 ? names.join(".") : "(module)";
  }

  private emptyAnswers(tree: ts.SourceFile): string[] {
    const owners: string[] = [];

    new SyntaxNode(tree).each((node) => {
      if (
        ts.isCatchClause(node) &&
        this.callsOut(node.parent.tryBlock) &&
        this.answersEmpty(node)
      ) {
        owners.push(this.ownerOf(node));
      }
    });

    return owners;
  }
}
