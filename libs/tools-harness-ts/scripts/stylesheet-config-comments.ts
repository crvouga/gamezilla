import { Input } from 'postcss';
import tokenize from 'postcss/lib/tokenize';
import { CST, isMap, isScalar, Lexer, LineCounter, parseDocument } from 'yaml';

export function isStylesheetOrConfig(path: string): boolean {
  return (
    /\.(?:css|ya?ml)$/.test(path) &&
    !path.startsWith('.agents/skills/') &&
    !path.startsWith('specs/')
  );
}

function cssCommentOffsets(path: string, text: string): number[] {
  if (!text.includes('/*')) return [];
  const input = new Input(text, { from: path, map: false });
  const tokens = tokenize(input);
  const offsets: number[] = [];
  for (let token = tokens.nextToken(); token; token = tokens.nextToken()) {
    if (token[0] === 'comment')
      offsets.push(token[2]! + text.length - input.css.length);
  }
  return offsets;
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

function permissionCommentOffsets(path: string, text: string): Set<number> {
  const offsets = new Set<number>();
  if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) return offsets;
  const workflow = parseDocument(text);
  const jobs = workflow.get('jobs', true);
  const mappings = [workflow.get('permissions', true)];
  if (isMap(jobs))
    for (const job of jobs.items)
      if (isMap(job.value)) mappings.push(job.value.get('permissions', true));
  for (const mapping of mappings) {
    if (!isMap(mapping)) continue;
    for (const { key, value } of mapping.items) {
      if (!isScalar(key) || !isScalar(value) || !value.comment || !value.range)
        continue;
      if (key.value === 'contents' && value.value === 'read') continue;
      if (!['read', 'write', 'none'].includes(String(value.value))) continue;
      const [, end, endWithComment] = value.range;
      const trailing = text.slice(end, endWithComment);
      const match = /^[ \t]+(#\s*[^\s#])/.exec(trailing);
      if (match) offsets.add(end + trailing.indexOf('#'));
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
