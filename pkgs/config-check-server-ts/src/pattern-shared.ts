import ts from 'typescript';
export type Report = (pos: number, rule: string, message: string) => void;

export function memberName(
  name: ts.PropertyName | undefined
): string | undefined {
  if (name === undefined) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return undefined;
}
