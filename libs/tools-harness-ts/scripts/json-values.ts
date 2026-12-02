// Every scan below steps through input that is finite by construction, so each
// loop carries this counted bound; exceeding it means the input is not JSON.
const MAX_STEPS = Number.MAX_SAFE_INTEGER;

export class JsonValues {
  private readonly chunks: Iterator<string>;
  private chunk = '';
  private offset = 0;

  constructor(chunks: Iterable<string>) {
    this.chunks = chunks[Symbol.iterator]();
  }

  close(): void {
    this.chunks.return?.();
  }

  private current(): string | undefined {
    if (this.offset < this.chunk.length) return this.chunk[this.offset];
    for (let step = 0; step < MAX_STEPS; step++) {
      const next = this.chunks.next();
      if (next.done) return undefined;
      this.chunk = next.value;
      this.offset = 0;
      if (this.chunk.length > 0) return this.chunk[0];
    }
    throw limitExceeded();
  }

  peek(): string | undefined {
    for (let step = 0; step < MAX_STEPS; step++) {
      if (!isSpace(this.current())) return this.current();
      this.offset++;
    }
    throw limitExceeded();
  }

  consume(expected: string): void {
    if (this.peek() !== expected)
      throw new Error(`JSON projection: expected ${expected}`);
    this.offset++;
  }

  value(): string {
    const first = this.peek();
    if (first === undefined) throw new Error('JSON projection: missing value');
    const state = newValueState(first);
    const parts: string[] = [];
    for (let step = 0; step < MAX_STEPS; step++) {
      if (this.current() === undefined) return endOfInput(state, parts);
      if (this.scanSegment(state, parts)) return parts.join('');
    }
    throw limitExceeded();
  }

  private scanSegment(state: ValueState, parts: string[]): boolean {
    const start = this.offset;
    this.scanChunk(state);
    parts.push(this.chunk.slice(start, this.offset));
    return state.done;
  }

  private scanChunk(state: ValueState): void {
    for (
      let index = this.offset;
      index < this.chunk.length && !state.done;
      index++
    ) {
      if (!scanCharacter(state, this.chunk.charAt(index))) return;
      this.offset = index + 1;
    }
  }
}

type ValueState = {
  readonly kind: 'string' | 'compound' | 'primitive';
  readonly stack: string[];
  quoted: boolean;
  escaped: boolean;
  done: boolean;
};

function limitExceeded(): RangeError {
  return new RangeError('JSON projection: scan exceeds its step limit');
}

function kindOf(first: string): ValueState['kind'] {
  if (first === '"') return 'string';
  return first === '{' || first === '[' ? 'compound' : 'primitive';
}

function newValueState(first: string): ValueState {
  return {
    kind: kindOf(first),
    stack: [],
    quoted: false,
    escaped: false,
    done: false,
  };
}

function endOfInput(state: ValueState, parts: string[]): string {
  if (state.kind === 'primitive') return parts.join('');
  throw new Error('JSON projection: truncated value');
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && ' \n\r\t'.includes(character);
}

function scanCharacter(state: ValueState, character: string): boolean {
  if (state.kind === 'primitive') return scanPrimitive(state, character);
  if (state.quoted) scanQuoted(state, character);
  else scanUnquoted(state, character);
  return true;
}

function scanPrimitive(state: ValueState, character: string): boolean {
  state.done = isSpace(character) || ',]}'.includes(character);
  return !state.done;
}

function scanQuoted(state: ValueState, character: string): void {
  if (state.escaped) state.escaped = false;
  else if (character === '\\') state.escaped = true;
  else if (character === '"') {
    state.quoted = false;
    state.done = state.kind === 'string';
  }
}

function scanUnquoted(state: ValueState, character: string): void {
  if (character === '"') state.quoted = true;
  else if (character === '{' || character === '[') state.stack.push(character);
  else if (character === '}' || character === ']')
    closeDelimiter(state, character);
}

function closeDelimiter(state: ValueState, character: '}' | ']'): void {
  const opening = state.stack.pop();
  if (opening !== (character === '}' ? '{' : '['))
    throw new Error('JSON projection: mismatched delimiter');
  state.done = state.stack.length === 0;
}
