const BLOCK_SCALARS: ReadonlySet<string> = new Set(['|', '|-', '>', '>-']);

function lineIndent(line: string): number {
  const match = /^\s*/.exec(line);
  return match === null ? 0 : match[0].length;
}

function unquoteRun(inline: string): string {
  const quote = inline[0];
  if (quote !== "'" && quote !== '"') return inline;
  if (!inline.endsWith(quote) || inline.length < 2) return inline;
  return inline.slice(1, -1);
}

function readRunLine(
  line: string
): { readonly indent: number; readonly inline: string } | null {
  const match = /^(\s*)run:\s*(.*)$/.exec(line);
  if (match === null) return null;
  const indent = match[1]?.length ?? 0;
  const raw = match[2] ?? '';
  return { indent, inline: raw.replace(/^&\S+\s+/, '').trim() };
}

function blockBody(
  lines: readonly string[],
  start: number,
  indent: number
): string {
  const chunk: string[] = [];
  for (let inner = start; inner < lines.length; inner += 1) {
    const next = lines[inner] ?? '';
    if (next.trim() === '') {
      chunk.push(next);
      continue;
    }
    if (lineIndent(next) <= indent) break;
    chunk.push(next);
  }
  return chunk.join('\n');
}

export function runBodies(text: string): readonly string[] {
  const bodies: string[] = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = readRunLine(lines[index] ?? '');
    if (parsed === null) continue;
    if (BLOCK_SCALARS.has(parsed.inline)) {
      bodies.push(blockBody(lines, index + 1, parsed.indent));
      continue;
    }
    const inline = unquoteRun(parsed.inline);
    if (inline !== '') bodies.push(inline);
  }
  return bodies;
}
