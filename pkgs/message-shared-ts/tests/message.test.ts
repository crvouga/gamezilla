import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  asKeyword,
  isNamespacedKeyword,
} from '@pkgs/keyword-shared-ts/keyword';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  acceptUnknownPayload,
  createMessageNamespace,
  isMessageEnvelope,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';

function useTestCrashHandler(): void {
  let disposeTestCrashHandler: (() => void) | undefined;
  beforeAll(() => {
    disposeTestCrashHandler = Assert.registerCrashHandler({
      priority: 0,
      match: () => true,
      crash(message, context) {
        throw new Error(
          context === undefined
            ? message
            : `${message} ${JSON.stringify(context)}`
        );
      },
    });
  });
  afterAll(() => {
    present(disposeTestCrashHandler, 'test crash handler')();
  });
}

useTestCrashHandler();

function registerNamespaceRejectionTests(): void {
  it('rejects zero segments', () => {
    expect(() => createMessageNamespace()).toThrow();
  });

  it('rejects empty segment', () => {
    expect(() => createMessageNamespace('')).toThrow();
  });

  it('rejects slash in segment', () => {
    expect(() => createMessageNamespace('a/b')).toThrow();
  });

  it('rejects camelCase segment', () => {
    expect(() => createMessageNamespace('ticTacToe')).toThrow();
  });

  it('rejects empty name', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    expect(() => ns('', acceptUnknownPayload)).toThrow();
  });

  it('rejects slash in name', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    expect(() => ns('foo/bar', acceptUnknownPayload)).toThrow();
  });
}

function registerNamespaceTagTests(): void {
  it('joins variadic segments with dots', () => {
    const ns = createMessageNamespace('tic', 'tac', 'toe');
    expect(ns.prefix).toBe('tic.tac.toe');
    const Foo = ns(
      'foo',
      (p): p is { x: number } => isPlainRecord(p) && typeof p['x'] === 'number'
    );
    expect(Foo.type).toBe(asKeyword('tic.tac.toe/foo'));
  });

  it('builds full type as prefix/name', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns(
      'foo',
      (p): p is { x: number } => isPlainRecord(p) && typeof p['x'] === 'number'
    );
    expect(Foo.type).toBe(asKeyword('tic-tac-toe/foo'));
    const m = Foo({ x: 1 });
    expect(m).toEqual({
      type: asKeyword('tic-tac-toe/foo'),
      payload: { x: 1 },
    });
  });

  it('constructor throws when validator rejects', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns(
      'foo',
      (p): p is { x: number } => isPlainRecord(p) && typeof p['x'] === 'number'
    );
    expect(() => Foo({ x: 'bad' })).toThrow();
  });
}

function registerNamespaceIsTests(): void {
  it('Foo.is narrows and rejects other tags', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns('foo', acceptUnknownPayload);
    const Bar = ns('bar', acceptUnknownPayload);
    const a: Message = Foo({});
    expect(Foo.is(a)).toBe(true);
    expect(Bar.is(a)).toBe(false);
    const b = Bar({});
    expect(Foo.is(b)).toBe(false);
    expect(b.type).toBe(Bar.type);
  });

  it('Foo.is rejects payload when validator fails', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns(
      'foo',
      (p): p is { x: number } => isPlainRecord(p) && typeof p['x'] === 'number'
    );
    const msg: Message = { type: Foo.type, payload: { x: 'nope' } };
    expect(Foo.is(msg)).toBe(false);
  });
}

function registerNamespaceOwnershipTests(): void {
  it('owns returns true only for messages in that namespace', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns('foo', acceptUnknownPayload);
    expect(ns.owns(Foo({}))).toBe(true);
    expect(ns.owns({ type: asKeyword('other/foo'), payload: null })).toBe(
      false
    );
  });

  it('tag type is a valid namespaced keyword', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns('foo', acceptUnknownPayload);
    expect(isNamespacedKeyword(Foo.type)).toBe(true);
  });
}

describe('createMessageNamespace', () => {
  registerNamespaceRejectionTests();
  registerNamespaceTagTests();
  registerNamespaceIsTests();
  registerNamespaceOwnershipTests();
});

describe('isMessageEnvelope', () => {
  it('accepts a message from createMessageNamespace', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns('foo', acceptUnknownPayload);
    const m = Foo({});
    expect(isMessageEnvelope(m)).toBe(true);
  });

  it('rejects missing payload key', () => {
    expect(isMessageEnvelope({ type: 'tic-tac-toe/foo' } as unknown)).toBe(
      false
    );
  });

  it('rejects non-namespaced type string', () => {
    expect(isMessageEnvelope({ type: 'not-a-keyword', payload: null })).toBe(
      false
    );
  });

  it('rejects type with single-char segment', () => {
    expect(isMessageEnvelope({ type: 'ab/c', payload: null })).toBe(false);
  });

  it('rejects non-objects', () => {
    expect(isMessageEnvelope(null)).toBe(false);
    expect(isMessageEnvelope('x')).toBe(false);
    expect(isMessageEnvelope([])).toBe(false);
  });

  it('allows opaque payload values', () => {
    const ns = createMessageNamespace('tic-tac-toe');
    const Foo = ns('foo', acceptUnknownPayload);
    expect(isMessageEnvelope({ type: Foo.type, payload: null })).toBe(true);
    expect(isMessageEnvelope({ type: Foo.type, payload: 42 })).toBe(true);
  });
});

describe('message tag recognition', () => {
  const ns = createMessageNamespace('tic-tac-toe');
  let checks = 0;
  const Move = ns('move', (payload): payload is { cell: number } => {
    checks += 1;
    return isPlainRecord(payload) && typeof payload['cell'] === 'number';
  });

  it('recognizes a message it built without validating it again', () => {
    const move = Move({ cell: 4 });
    const built = checks;
    expect(Move.is(move)).toBe(true);
    expect(Move.is(move)).toBe(true);
    expect(checks).toBe(built);
  });

  it('validates a structurally equal copy and a replaced payload', () => {
    const move: Message = Move({ cell: 4 });
    expect(Move.is({ ...move })).toBe(true);
    move.payload = { cell: 'centre' };
    expect(Move.is(move)).toBe(false);
  });
});
