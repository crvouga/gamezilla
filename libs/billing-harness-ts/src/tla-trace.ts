import { present } from './present-value';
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
  for (
    let step = 0;
    step < text.length && TOKEN.lastIndex < text.length;
    step++
  ) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (match === null) {
      if (text.slice(start).trim() === '') break;
      throw new Error(
        `unreadable TLA value near: ${text.slice(start, start + 40)}`
      );
    }
    tokens.push(present(match[1], 'match[1]'));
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

type ListFrame = {
  readonly shape: 'list';
  readonly wrap: 'seq' | 'set';
  readonly items: TlaValue[];
};

type RecordFrame = {
  readonly shape: 'record';
  readonly entries: Map<string, TlaValue>;
  field: string | undefined;
};

type MappingFrame = {
  readonly shape: 'mapping';
  readonly entries: Map<string, TlaValue>;
  key: string | undefined;
  afterValue: boolean;
};

type Frame = ListFrame | RecordFrame | MappingFrame;

function openFrame(token: string): Frame | undefined {
  if (token === '<<') return { shape: 'list', wrap: 'seq', items: [] };
  if (token === '{') return { shape: 'list', wrap: 'set', items: [] };
  if (token === '[')
    return { shape: 'record', entries: new Map(), field: undefined };
  if (token === '(')
    return {
      shape: 'mapping',
      entries: new Map(),
      key: undefined,
      afterValue: false,
    };
  return undefined;
}

function quotedString(token: string): string {
  const parsed: unknown = JSON.parse(token);
  if (typeof parsed === 'string') return parsed;
  throw new Error(`expected a quoted TLA string, found ${token}`);
}

function scalarOf(token: string): TlaValue {
  if (token === 'TRUE') return true;
  if (token === 'FALSE') return false;
  if (token.startsWith('"')) return quotedString(token);
  if (/^-?\d+$/.test(token)) return Number(token);
  return { kind: 'model', name: token };
}

function completedValue(frame: Frame): TlaValue {
  if (frame.shape === 'list') return { kind: frame.wrap, items: frame.items };
  return { kind: 'fn', entries: frame.entries };
}

const CLOSE_OF_LIST = { seq: '>>', set: '}' } as const;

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

  private takeComma(): void {
    if (this.peek() === ',') this.take(',');
  }

  value(): TlaValue {
    const stack: Frame[] = [];
    for (let step = 0; step <= this.tokens.length; step++) {
      const top = stack.at(-1);
      const finished =
        top === undefined ? this.readChild(stack) : this.advance(stack, top);
      if (finished !== undefined) return finished;
    }
    throw new Error('unterminated TLA value');
  }

  private readChild(stack: Frame[]): TlaValue | undefined {
    const token = this.take();
    const frame = openFrame(token);
    if (frame !== undefined) {
      stack.push(frame);
      return undefined;
    }
    const scalar = scalarOf(token);
    if (stack.length === 0) return scalar;
    this.deliver(stack, scalar);
    return undefined;
  }

  private advance(stack: Frame[], top: Frame): TlaValue | undefined {
    if (top.shape === 'list') return this.advanceList(stack, top);
    if (top.shape === 'record') return this.advanceRecord(stack, top);
    return this.advanceMapping(stack, top);
  }

  private advanceList(stack: Frame[], frame: ListFrame): TlaValue | undefined {
    const close = CLOSE_OF_LIST[frame.wrap];
    if (this.peek() === close) {
      this.take(close);
      return this.finish(stack);
    }
    return this.readChild(stack);
  }

  private advanceRecord(
    stack: Frame[],
    frame: RecordFrame
  ): TlaValue | undefined {
    if (this.peek() === ']') {
      this.take(']');
      return this.finish(stack);
    }
    frame.field = this.take();
    this.take('|->');
    return this.readChild(stack);
  }

  private advanceMapping(
    stack: Frame[],
    frame: MappingFrame
  ): TlaValue | undefined {
    if (frame.key !== undefined) return this.readChild(stack);
    if (frame.afterValue) {
      if (this.peek() !== '@@') {
        this.take(')');
        return this.finish(stack);
      }
      this.take('@@');
      frame.afterValue = false;
    }
    return this.readChild(stack);
  }

  private deliver(stack: Frame[], value: TlaValue): void {
    const frame = present(stack.at(-1), 'open TLA container');
    if (frame.shape === 'list') {
      frame.items.push(value);
      this.takeComma();
    } else if (frame.shape === 'record') {
      frame.entries.set(present(frame.field, 'record field'), value);
      frame.field = undefined;
      this.takeComma();
    } else {
      this.deliverMapping(frame, value);
    }
  }

  private deliverMapping(frame: MappingFrame, value: TlaValue): void {
    if (frame.key === undefined) {
      frame.key = keyOf(value);
      this.take(':>');
      return;
    }
    frame.entries.set(frame.key, value);
    frame.key = undefined;
    frame.afterValue = true;
  }

  private finish(stack: Frame[]): TlaValue | undefined {
    const value = completedValue(present(stack.pop(), 'open TLA container'));
    if (stack.length === 0) return value;
    this.deliver(stack, value);
    return undefined;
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
  const pairCount = Math.floor(parts.length / 2);
  for (let pair = 0; pair < pairCount; pair++) {
    const index = pair * 2;
    state.set(
      present(parts[index], 'parts[index]'),
      parseTlaValue(present(parts[index + 1], 'parts[index + 1]').trim())
    );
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
