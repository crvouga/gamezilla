import ts from 'typescript';

const HARNESS_TEST = /^(?:\.\.?\/)+storybook\/browser-test$/;

function isPlaywrightModule(specifier: string): boolean {
  return specifier === '@playwright/test' || HARNESS_TEST.test(specifier);
}

function isPlaywrightTestImport(
  statement: ts.Statement
): statement is ts.ImportDeclaration {
  return (
    ts.isImportDeclaration(statement) &&
    ts.isStringLiteral(statement.moduleSpecifier) &&
    isPlaywrightModule(statement.moduleSpecifier.text) &&
    !statement.importClause?.isTypeOnly
  );
}

function namedTestBindings(statement: ts.ImportDeclaration): string[] {
  const bindings = statement.importClause?.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return [];
  return bindings.elements
    .filter(
      (binding) =>
        !binding.isTypeOnly &&
        (binding.propertyName?.text ?? binding.name.text) === 'test'
    )
    .map((binding) => binding.name.text);
}

function importedTests(source: ts.SourceFile): Set<string> {
  return new Set(
    source.statements.filter(isPlaywrightTestImport).flatMap(namedTestBindings)
  );
}

function hasFunctionArgument(call: ts.CallExpression): boolean {
  return call.arguments
    .slice(1)
    .some(
      (argument) =>
        ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)
    );
}

function isRegisteredTest(
  statement: ts.Statement,
  body: string,
  names: ReadonlySet<string>,
  marker: string
): boolean {
  if (
    !ts.isExpressionStatement(statement) ||
    !ts.isCallExpression(statement.expression)
  )
    return false;
  const call = statement.expression;
  if (
    !ts.isIdentifier(call.expression) ||
    !names.has(call.expression.text) ||
    !call.arguments[0] ||
    !ts.isStringLiteral(call.arguments[0])
  )
    return false;
  if (!hasFunctionArgument(call)) return false;
  return (
    ts.getLeadingCommentRanges(body, statement.getFullStart()) ?? []
  ).some(
    (comment) => body.slice(comment.pos, comment.end).trim() === `// ${marker}`
  );
}

export function playwrightRegressionProof(
  body: string,
  marker: string
): string | null {
  const source = ts.createSourceFile(
    'regression.checks.ts',
    body,
    ts.ScriptTarget.Latest,
    true
  );
  const names = importedTests(source);
  const registered = source.statements.some((statement) =>
    isRegisteredTest(statement, body, names, marker)
  );
  return registered
    ? null
    : 'requires a marked, literal Playwright test imported from @playwright/test (or storybook/browser-test) at module scope';
}
