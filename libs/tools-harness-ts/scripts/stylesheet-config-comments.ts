import { Input } from 'postcss';
import tokenize from 'postcss/lib/tokenize';
import { CST, isMap, isScalar, Lexer, LineCounter, parseDocument } from 'yaml';

export function isStylesheetOrConfig(path: string): boolean {
  return /\.(?:css|ya?ml)$/.test(path) && !path.startsWith('specs/');
}

function cssCommentOffsets(path: string, text: string): number[] {
  if (!text.includes('/*')) return [];
  const input = new Input(text, { from: path, map: false });
  const tokens = tokenize(input);
  const offsets: number[] = [];
  for (let consumed = 0; consumed <= text.length; consumed++) {
    const token = tokens.nextToken();
    if (token === undefined) return offsets;
    if (token[0] === 'comment')
      offsets.push(token[2] + text.length - input.css.length);
  }
  throw new RangeError(
    `${path}: CSS tokenizer did not finish within its input`
  );
}

function isActionDirective(
  path: string,
  text: string,
  start: number,
  token: string
): boolean {
  if (!path.startsWith('.github/')) return false;
  if (/^# zizmor: ignore\[[a-z-]+(?:,[a-z-]+)*\]$/.test(token)) return true;
  const line = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
  return (
    /^\s*(?:- )?uses:\s+[\w./-]+@[a-f\d]{40}\s+$/i.test(line) &&
    /^# v?\d+(?:\.\d+)*(?:-[\w.-]+)?\s*$/.test(token)
  );
}

type WorkflowDocument = ReturnType<typeof parseDocument>;

function permissionMappings(workflow: WorkflowDocument): unknown[] {
  const jobs = workflow.get('jobs', true);
  const mappings: unknown[] = [workflow.get('permissions', true)];
  if (isMap(jobs))
    for (const job of jobs.items)
      if (isMap(job.value)) mappings.push(job.value.get('permissions', true));
  return mappings;
}

function permissionCommentOffset(
  text: string,
  key: unknown,
  value: unknown
): number | undefined {
  if (!isScalar(key) || !isScalar(value) || !value.comment || !value.range)
    return undefined;
  if (key.value === 'contents' && value.value === 'read') return undefined;
  if (!['read', 'write', 'none'].includes(String(value.value)))
    return undefined;
  const [, end, endWithComment] = value.range;
  const trailing = text.slice(end, endWithComment);
  if (!/^[ \t]+(#\s*[^\s#])/.test(trailing)) return undefined;
  return end + trailing.indexOf('#');
}

function permissionCommentOffsets(path: string, text: string): Set<number> {
  const offsets = new Set<number>();
  if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) return offsets;
  for (const mapping of permissionMappings(parseDocument(text))) {
    if (!isMap(mapping)) continue;
    for (const { key, value } of mapping.items) {
      const offset = permissionCommentOffset(text, key, value);
      if (offset !== undefined) offsets.add(offset);
    }
  }
  return offsets;
}

function yamlCommentOffsets(path: string, text: string): number[] {
  if (!text.includes('#')) return [];
  const offsets: number[] = [];
  const permissions = permissionCommentOffsets(path, text);
  let scalar = false;
  let offset = 0;
  for (const token of new Lexer().lex(text)) {
    if (token === CST.DOCUMENT || token === CST.FLOW_END) continue;
    if (token === CST.SCALAR) {
      scalar = true;
      continue;
    }
    if (
      !scalar &&
      CST.tokenType(token) === 'comment' &&
      !permissions.has(offset) &&
      !isActionDirective(path, text, offset, token)
    )
      offsets.push(offset);
    offset += token.length;
    scalar = false;
  }
  return offsets;
}

export function stylesheetConfigViolations(
  path: string,
  text: string
): string[] {
  if (!isStylesheetOrConfig(path)) return [];
  if (
    /^\.github\/workflows\/[^/]+\.lock\.yml$/.test(path) &&
    text.startsWith('# gh-aw-metadata: ')
  )
    return [];
  const offsets = path.endsWith('.css')
    ? cssCommentOffsets(path, text)
    : yamlCommentOffsets(path, text);
  if (!offsets.length) return [];
  const lines = new LineCounter();
  lines.addNewLine(0);
  for (const newline of text.matchAll(/\r\n?|\n/g))
    lines.addNewLine(newline.index + newline[0].length);
  return offsets.map((offset) => {
    const { line, col } = lines.linePos(offset);
    return `${path}:${line}:${col}: Remove the source comment.`;
  });
}
