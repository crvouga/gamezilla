import type { CssRuleFact } from './inventory-types';

type Frame = { readonly prelude: string; declarations: string };

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

function declarationsOf(text: string): string[] {
  return text
    .split(';')
    .map(squash)
    .filter((d) => d !== '');
}

function closeFrame(
  stack: Frame[],
  buffer: string,
  file: string,
  out: CssRuleFact[]
): void {
  const frame = stack.pop();
  if (frame === undefined) return;
  const declarations = declarationsOf(`${frame.declarations}${buffer}`);
  if (declarations.length === 0) return;
  out.push({
    file,
    context: stack
      .map((f) => f.prelude)
      .filter((p) => p.startsWith('@'))
      .join(' › '),
    selector: frame.prelude,
    declarations,
  });
}

function endDeclaration(stack: Frame[], buffer: string): void {
  const frame = stack[stack.length - 1];
  if (frame !== undefined) frame.declarations += `${buffer};`;
}

export function readCssRules(file: string, css: string): CssRuleFact[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const stack: Frame[] = [];
  const out: CssRuleFact[] = [];
  let buffer = '';
  for (const char of text) {
    if (char === '{') {
      stack.push({ prelude: squash(buffer), declarations: '' });
      buffer = '';
    } else if (char === '}') {
      closeFrame(stack, buffer, file, out);
      buffer = '';
    } else if (char === ';') {
      endDeclaration(stack, buffer);
      buffer = '';
    } else {
      buffer += char;
    }
  }
  return out;
}
