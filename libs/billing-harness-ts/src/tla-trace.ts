export type TlaValue =
  | number
  | boolean
  | string
  | { readonly kind: 'model'; readonly name: string }
  | { readonly kind: 'seq'; readonly items: readonly TlaValue[] }
  | { readonly kind: 'set'; readonly items: readonly TlaValue[] }
  | { readonly kind: 'fn'; readonly entries: ReadonlyMap<string, TlaValue> };

export type TlaState = ReadonlyMap<string, TlaValue>;

const TOKEN =
  /\s*(<<|>>|\|->|:>|@@|\.\.|[[\](){},]|"(?:[^"\\]|\\.)*"|-?\d+|[A-Za-z_][A-Za-z0-9_]*)/y;

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (match === null) {
      if (text.slice(start).trim() === '') break;
      throw new Error(
        `unreadable TLA value near: ${text.slice(start, start + 40)}`
      );
    }
    tokens.push(match[1]!);
  }
  return tokens;
}

function keyOf(value: TlaValue): string {
  if (typeof value === 'object') {
    if (value.kind === 'model') return value.name;
    throw new Error('only scalar function keys are supported');
  }
  return String(value);
}

class Reader {
  private at = 0;
  constructor(private readonly tokens: readonly string[]) {}

  done(): boolean {
    return this.at >= this.tokens.length;
  }

  private peek(): string | undefined {
    return this.tokens[this.at];
  }

  private take(expected?: string): string {
    const token = this.tokens[this.at];
    if (token === undefined || (expected !== undefined && token !== expected))
      throw new Error(
        `expected ${expected ?? 'a token'}, found ${token ?? 'end'}`
      );
    this.at += 1;
    return token;
  }

  private list(close: string): TlaValue[] {
    const items: TlaValue[] = [];
    while (this.peek() !== close) {
      items.push(this.value());
      if (this.peek() === ',') this.take(',');
    }
    this.take(close);
    return items;
  }

  private record(): TlaValue {
    const entries = new Map<string, TlaValue>();
    while (this.peek() !== ']') {
      const field = this.take();
      this.take('|->');
      entries.set(field, this.value());
      if (this.peek() === ',') this.take(',');
    }
    this.take(']');
    return { kind: 'fn', entries };
  }

  private mapping(): TlaValue {
    const entries = new Map<string, TlaValue>();
    for (;;) {
      const key = keyOf(this.value());
      this.take(':>');
      entries.set(key, this.value());
      if (this.peek() !== '@@') break;
      this.take('@@');
    }
    this.take(')');
    return { kind: 'fn', entries };
  }

  value(): TlaValue {
    const token = this.take();
    if (token === '<<') return { kind: 'seq', items: this.list('>>') };
    if (token === '{') return { kind: 'set', items: this.list('}') };
    if (token === '[') return this.record();
    if (token === '(') return this.mapping();
    if (token === 'TRUE') return true;
    if (token === 'FALSE') return false;
    if (token.startsWith('"')) return JSON.parse(token) as string;
    if (/^-?\d+$/.test(token)) return Number(token);
    return { kind: 'model', name: token };
  }
}

function parseTlaValue(text: string): TlaValue {
  const reader = new Reader(tokenize(text));
  const value = reader.value();
  if (!reader.done()) throw new Error(`trailing input in TLA value: ${text}`);
  return value;
}

function parseState(body: string): TlaState {
  const state = new Map<string, TlaValue>();
  const parts = body.split(/^\/\\ (\w+) = /m).slice(1);
  for (let index = 0; index + 1 < parts.length; index += 2) {
    state.set(parts[index]!, parseTlaValue(parts[index + 1]!.trim()));
  }
  return state;
}

export function parseCounterexample(output: string): readonly TlaState[] {
  const start = output.search(
    /Error: (?:The behavior up to this point is|The following behavior constitutes a counter-example):/
  );
  if (start < 0) return [];
  return output
    .slice(start)
    .split(/^State \d+: .*$/m)
    .slice(1)
    .map((block) => block.split(/\n\s*\n/)[0] ?? '')
    .map(parseState);
}

export function parseSimulationTrace(module: string): readonly TlaState[] {
  return module
    .split(/^STATE_\d+ ==\s*$/m)
    .slice(1)
    .map((block) => block.replace(/^=+\s*$/m, ''))
    .map(parseState);
}

export function field(value: TlaValue | undefined, name: string): TlaValue {
  if (typeof value === 'object' && value.kind === 'fn') {
    const found = value.entries.get(name);
    if (found !== undefined) return found;
  }
  if (typeof value === 'object' && value.kind === 'seq') {
    const found = value.items[Number(name) - 1];
    if (found !== undefined) return found;
  }
  throw new Error(`no ${name} in TLA value`);
}

export function asNumber(value: TlaValue): number {
  if (typeof value !== 'number') throw new Error('expected a TLA number');
  return value;
}

export function asString(value: TlaValue): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value.kind === 'model') return value.name;
  throw new Error('expected a TLA string');
}

export function asBoolean(value: TlaValue): boolean {
  if (typeof value !== 'boolean') throw new Error('expected a TLA boolean');
  return value;
}
