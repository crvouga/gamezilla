export type QuintDeclarationKind =
  | 'type'
  | 'variant'
  | 'var'
  | 'const'
  | 'val'
  | 'def'
  | 'temporal'
  | 'action';

export type QuintDeclaration = {
  readonly name: string;
  readonly kind: QuintDeclarationKind;
  readonly line: number;
};

export type QuintImport = {
  readonly what: string;
  readonly from: string;
  readonly line: number;
};

export type QuintNames = {
  readonly module: string | null;
  readonly imports: readonly QuintImport[];
  readonly declarations: readonly QuintDeclaration[];
};

function blankNoise(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/"(?:[^"\\\n]|\\.)*"/g, (m) => `"${' '.repeat(m.length - 2)}"`);
}

type DeclaredKind = Exclude<QuintDeclarationKind, 'variant'>;

const DECLARED_KINDS: ReadonlyMap<string, DeclaredKind> = new Map<
  string,
  DeclaredKind
>([
  ['type', 'type'],
  ['var', 'var'],
  ['const', 'const'],
  ['val', 'val'],
  ['def', 'def'],
  ['action', 'action'],
  ['temporal', 'temporal'],
]);

const MODULE = /^module\s+([A-Za-z_]\w*)/m;
const IMPORT = /^\s*import\s+([\w.*]+)(?:\s+as\s+\w+)?\s+from\s+"([^"]+)"/;
const DECLARATION =
  /^ {2}(?:pure\s+)?(type|var|const|val|def|action|temporal)\s+([A-Za-z_]\w*)/;
const TOP_LEVEL = /^ {0,2}\S/;

const BRACKET_DEPTH: ReadonlyMap<string, number> = new Map([
  ['(', 1],
  ['{', 1],
  ['[', 1],
  [')', -1],
  ['}', -1],
  [']', -1],
]);

/** The text of a type body with everything nested inside brackets removed. */
function topLevelText(body: string): string {
  let depth = 0;
  let flat = '';
  for (const ch of body) {
    const step = BRACKET_DEPTH.get(ch);
    if (step !== undefined) depth += step;
    else if (depth === 0) flat += ch;
  }
  return flat;
}

function variantsOf(rhs: string): readonly string[] {
  const body = rhs.trim();
  if (body.startsWith('{')) return [];
  const flat = topLevelText(body);
  if (!flat.includes('|')) return [];
  return flat
    .split('|')
    .map((part) => /^\s*([A-Za-z_]\w*)/.exec(part)?.[1])
    .filter((name): name is string => name !== undefined);
}

function typeVariants(
  lines: readonly string[],
  from: number
): readonly QuintDeclaration[] {
  const head = lines[from] ?? '';
  if (!head.includes('=')) return [];
  let rhs = head.slice(head.indexOf('=') + 1);
  for (
    let end = from + 1;
    end < lines.length && !TOP_LEVEL.test(lines[end] ?? '');
    end += 1
  ) {
    rhs += `\n${lines[end] ?? ''}`;
  }
  return variantsOf(rhs).map((name) => {
    const pattern = new RegExp(`(^|[|\\s])${name}\\b`);
    const at = lines.findIndex(
      (text, index) => index >= from && pattern.test(text)
    );
    return { name, kind: 'variant', line: at + 1 };
  });
}

function importAt(
  line: string,
  raw: string,
  lineNo: number
): QuintImport | undefined {
  if (!/^\s*import\b/.test(line)) return undefined;
  const imported = IMPORT.exec(raw);
  if (imported === null) return undefined;
  return { what: imported[1] ?? '', from: imported[2] ?? '', line: lineNo };
}

export function quintNames(source: string): QuintNames {
  const clean = blankNoise(source);
  const lines = clean.split('\n');
  const raw = source.split('\n');
  const imports: QuintImport[] = [];
  const declarations: QuintDeclaration[] = [];
  lines.forEach((line, i) => {
    const imported = importAt(line, raw[i] ?? '', i + 1);
    if (imported !== undefined) {
      imports.push(imported);
      return;
    }
    const match = DECLARATION.exec(line);
    const kind = DECLARED_KINDS.get(match?.[1] ?? '');
    if (match === null || kind === undefined) return;
    declarations.push({ name: match[2] ?? '', kind, line: i + 1 });
    if (kind === 'type') declarations.push(...typeVariants(lines, i));
  });
  return {
    module: MODULE.exec(clean)?.[1] ?? null,
    imports,
    declarations,
  };
}
