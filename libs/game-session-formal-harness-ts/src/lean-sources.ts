// @io-wall-ok filesystem

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LEAN_DIR, LEAN_SOURCE_DIR } from './paths';

const FORBIDDEN_LEAN_CONSTRUCTS = [
  'sorry',
  'admit',
  'axiom',
  'native_decide',
  'unsafe',
  'partial',
  'opaque',
  'implemented_by',
  'extern',
] as const;

export function forbiddenLeanConstructs(source: string): readonly string[] {
  const code = source.replace(/\/-[\s\S]*?-\//g, '').replace(/--.*$/gm, '');
  return FORBIDDEN_LEAN_CONSTRUCTS.filter((word) =>
    new RegExp(`(^|[^A-Za-z0-9_'.])${word}([^A-Za-z0-9_']|$)`, 'm').test(code)
  );
}

export function leanSourceFiles(): readonly string[] {
  return [
    join(LEAN_DIR, 'sessionproofs.lean'),
    ...readdirSync(LEAN_SOURCE_DIR)
      .filter((name) => name.endsWith('.lean'))
      .sort()
      .map((name) => join(LEAN_SOURCE_DIR, name)),
  ];
}
