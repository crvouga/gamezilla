import { posix } from 'node:path';

import type { RenamePlan } from './rename-plan';
import { mapPath } from './rename-plan';
import type { AliasRule } from './workspace-resolver';
import { resolveAlias, specifierFor } from './workspace-resolver';

const PROBE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.d.ts',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '/index.ts',
  '/index.tsx',
  '/index.js',
] as const;

const TOKEN_CHAR = /[A-Za-z0-9_.\-/@~*\\]/;
const TRAILING_PUNCT = /[.,:;]+$/;

export interface RewriteContext {
  readonly plan: RenamePlan;
  readonly files: ReadonlySet<string>;
  readonly dirs: ReadonlySet<string>;
  readonly packageRoots: ReadonlySet<string>;
  readonly aliases: readonly AliasRule[];
  readonly uniqueNames: ReadonlyMap<string, string>;
  readonly homes: ReadonlyMap<string, ReadonlySet<string>>;
  readonly oldNames: ReadonlySet<string>;
  readonly needles: RegExp;
}

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly token: string;
  readonly replacement?: string;
}

export interface RewriteResult {
  readonly text: string;
  readonly edits: number;
  readonly heuristic: readonly Finding[];
  readonly manual: readonly Finding[];
}

const IMPORT_EXT = /\.(d\.ts|ts|tsx|js|jsx|mjs|cjs|json)$/;

function importStem(name: string): string {
  return name.replace(IMPORT_EXT, '');
}

function addName(
  names: Map<string, Set<string>>,
  from: string,
  to: string
): void {
  if (from === to) return;
  const set = names.get(from) ?? new Set<string>();
  set.add(to);
  names.set(from, set);
}

interface RenamedNames {
  readonly segments: Map<string, Set<string>>;
  readonly homes: Map<string, Set<string>>;
  readonly importStems: Set<string>;
}

function collectRenamedNames(plan: RenamePlan): RenamedNames {
  const out: RenamedNames = {
    segments: new Map(),
    homes: new Map(),
    importStems: new Set(),
  };
  for (const [from, to] of plan.files) {
    const a = from.split('/');
    const b = to.split('/');
    for (let i = 0; i < a.length; i += 1) {
      const name = a[i] ?? '';
      if (name === b[i]) continue;
      addName(out.segments, name, b[i] ?? '');
      const homes = out.homes.get(name) ?? new Set<string>();
      homes.add(a.slice(0, i + 1).join('/'));
      out.homes.set(name, homes);
    }
    const stem = importStem(a.at(-1) ?? '');
    if (stem !== a.at(-1)) out.importStems.add(stem);
  }
  return out;
}

function markUnchangedUses(
  paths: readonly string[],
  plan: RenamePlan,
  names: Map<string, Set<string>>
): void {
  for (const path of paths) {
    if (plan.files.has(path)) continue;
    for (const seg of path.split('/')) names.get(seg)?.add(seg);
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ancestorDirs(path: string): string[] {
  const segments = path.split('/');
  const dirs: string[] = [];
  for (let depth = segments.length - 1; depth >= 1; depth--) {
    const dir = segments.slice(0, depth).join('/');
    if (dir !== '') dirs.push(dir);
  }
  return dirs;
}

function dirsOf(paths: readonly string[]): Set<string> {
  const dirs = new Set<string>();
  for (const path of paths) for (const dir of ancestorDirs(path)) dirs.add(dir);
  return dirs;
}

export function buildRewriteContext(
  plan: RenamePlan,
  paths: readonly string[],
  aliases: readonly AliasRule[]
): RewriteContext {
  const names = collectRenamedNames(plan);
  markUnchangedUses(paths, plan, names.segments);
  const uniqueNames = new Map<string, string>();
  for (const [from, tos] of names.segments) {
    const [only] = tos;
    if (tos.size === 1 && only !== undefined) uniqueNames.set(from, only);
  }
  const needles = new Set([...names.segments.keys(), ...names.importStems]);
  for (const n of [...needles]) {
    if (n.includes('.')) needles.add(n.replaceAll('.', '\\.'));
  }
  const sorted = [...needles].sort((a, b) => b.length - a.length);
  const packageRoots = new Set(
    paths
      .filter((p) => p.endsWith('/package.json'))
      .map((p) => p.slice(0, -'/package.json'.length))
  );
  return {
    plan,
    files: new Set(paths),
    dirs: dirsOf(paths),
    packageRoots,
    aliases,
    uniqueNames,
    homes: names.homes,
    oldNames: new Set(names.segments.keys()),
    needles: new RegExp(sorted.map(escapeRegExp).join('|') || '(?!)', 'g'),
  };
}

function joinRel(dir: string, rel: string): string | null {
  const joined = posix.normalize(
    dir === '' || dir === '.' ? rel : `${dir}/${rel}`
  );
  if (joined.startsWith('../') || joined === '..') return null;
  return joined === '.' ? '' : joined.replace(/\/$/, '');
}

interface Probe {
  readonly old: string;
  readonly tail: string;
}

function probe(ctx: RewriteContext, path: string | null): Probe | null {
  if (path === null || path === '') return null;
  for (const suffix of PROBE_SUFFIXES) {
    if (ctx.files.has(`${path}${suffix}`))
      return { old: `${path}${suffix}`, tail: suffix };
  }
  return ctx.dirs.has(path) ? { old: path, tail: '' } : null;
}

function packageRootOf(ctx: RewriteContext, file: string): string | null {
  const segments = file.split('/');
  for (let depth = segments.length - 1; depth >= 1; depth--) {
    const dir = segments.slice(0, depth).join('/');
    if (ctx.packageRoots.has(dir)) return dir;
  }
  return null;
}

function newTargetOf(ctx: RewriteContext, hit: Probe): string | null {
  const moved = mapPath(ctx.plan, hit.old);
  if (!moved.endsWith(hit.tail)) return null;
  return moved.slice(0, moved.length - hit.tail.length);
}

function relativeSpec(
  fromDir: string,
  target: string,
  original: string
): string {
  const rel = posix.relative(fromDir === '' ? '.' : fromDir, target) || '.';
  return original.startsWith('./') && !rel.startsWith('.') ? `./${rel}` : rel;
}

function mapRuleTarget(ctx: RewriteContext, target: string): string {
  return target.endsWith('/')
    ? `${mapPath(ctx.plan, target.slice(0, -1))}/`
    : mapPath(ctx.plan, target);
}

function viaAlias(
  ctx: RewriteContext,
  core: string
): string | null | undefined {
  for (const hit of resolveAlias(ctx.aliases, core)) {
    const found = probe(ctx, hit.path);
    if (found === null) continue;
    const target = newTargetOf(ctx, found);
    if (target === null) return null;
    return specifierFor(hit.rule, mapRuleTarget(ctx, hit.rule.target), target);
  }
  return undefined;
}

function rewriteRooted(
  ctx: RewriteContext,
  core: string
): string | null | undefined {
  const hit = probe(ctx, joinRel('', core.slice(1)));
  const target = hit === null ? undefined : newTargetOf(ctx, hit);
  return target === undefined || target === null ? target : `/${target}`;
}

function rebase(
  ctx: RewriteContext,
  hit: Probe,
  core: string,
  [oldBase, newBase]: readonly [string, string]
): string | null {
  const target = newTargetOf(ctx, hit);
  if (target === null) return null;
  return newBase === '' && oldBase === ''
    ? target
    : relativeSpec(newBase, target, core);
}

function candidateBases(
  ctx: RewriteContext,
  file: string,
  relative: boolean
): [string, string][] {
  const bases: [string, string][] = [
    [posix.dirname(file), posix.dirname(mapPath(ctx.plan, file))],
  ];
  const pkg = relative ? null : packageRootOf(ctx, file);
  if (pkg !== null) bases.push([pkg, mapPath(ctx.plan, pkg)]);
  if (!relative) bases.push(['', '']);
  return bases;
}

function rewriteRelative(
  ctx: RewriteContext,
  file: string,
  core: string
): string | null | undefined {
  const relative = core.startsWith('./') || core.startsWith('../');
  for (const [oldBase, newBase] of candidateBases(ctx, file, relative)) {
    const hit = probe(ctx, joinRel(oldBase, core));
    if (hit !== null) return rebase(ctx, hit, core, [oldBase, newBase]);
  }
  return undefined;
}

function rewriteCore(
  ctx: RewriteContext,
  file: string,
  core: string
): string | null | undefined {
  if (core.startsWith('@')) return viaAlias(ctx, core);
  if (core.startsWith('/')) return rewriteRooted(ctx, core);
  return rewriteRelative(ctx, file, core);
}

type TokenOutcome =
  | { readonly kind: 'resolved' | 'heuristic'; readonly value: string }
  | { readonly kind: 'manual' | 'none' };

function isRealSegment(seg: string | undefined): seg is string {
  return seg !== undefined && seg !== '' && seg !== '.' && seg !== '..';
}

function matchesHome(
  ctx: RewriteContext,
  segs: readonly string[],
  k: number
): boolean {
  const name = segs[k] ?? '';
  const before = segs.slice(0, k).filter(isRealSegment).at(-1);
  const after = segs[k + 1];
  const verifyAfter = isRealSegment(after) && !after.includes('*');
  for (const home of ctx.homes.get(name) ?? []) {
    const parent = home.includes('/')
      ? home.slice(0, home.lastIndexOf('/'))
      : '';
    const parentName = parent.slice(parent.lastIndexOf('/') + 1);
    if (before !== undefined && before !== parentName) continue;
    if (verifyAfter && probe(ctx, `${home}/${after}`) === null) continue;
    return true;
  }
  return false;
}

function heuristic(ctx: RewriteContext, token: string): TokenOutcome {
  const segs = token.split('/');
  const pathShaped = segs.length > 1;
  let changed = false;
  let mentions = false;
  const next = segs.map((seg, k) => {
    if (!ctx.oldNames.has(seg) || !(pathShaped || seg.includes('.'))) {
      return seg;
    }
    mentions = true;
    const to = ctx.uniqueNames.get(seg);
    if (to === undefined || !matchesHome(ctx, segs, k)) return seg;
    changed = true;
    return to;
  });
  if (changed) return { kind: 'heuristic', value: next.join('/') };
  return { kind: mentions ? 'manual' : 'none' };
}

function rewriteToken(
  ctx: RewriteContext,
  file: string,
  token: string
): TokenOutcome {
  if (!token.includes('\\.')) return rewritePlainToken(ctx, file, token);
  const outcome = rewritePlainToken(ctx, file, token.replaceAll('\\.', '.'));
  return 'value' in outcome
    ? { ...outcome, value: outcome.value.replaceAll('.', '\\.') }
    : outcome;
}

function rewritePlainToken(
  ctx: RewriteContext,
  file: string,
  token: string
): TokenOutcome {
  if (token.startsWith('//')) return { kind: 'none' };
  const glob = token.indexOf('*');
  const cut = glob === -1 ? token.length : token.lastIndexOf('/', glob) + 1;
  const head = token.slice(0, cut);
  const tail = token.slice(cut);
  const slash = head.length > 1 && head.endsWith('/') ? '/' : '';
  const core = slash === '' ? head : head.slice(0, -1);
  const next = core === '' ? undefined : rewriteCore(ctx, file, core);
  if (next === undefined) return heuristic(ctx, token);
  if (next === null) return { kind: 'manual' };
  return { kind: 'resolved', value: `${next}${slash}${tail}` };
}

function tokenStartBefore(text: string, start: number): number {
  for (let s = start; s > 0; s -= 1)
    if (!TOKEN_CHAR.test(text[s - 1] ?? '')) return s;
  return 0;
}

function tokenEndAfter(text: string, end: number): number {
  for (let e = end; e < text.length; e += 1)
    if (!TOKEN_CHAR.test(text[e] ?? '')) return e;
  return text.length;
}

function tokenBounds(
  text: string,
  start: number,
  end: number
): [number, number] {
  const s = tokenStartBefore(text, start);
  const e = tokenEndAfter(text, end);
  const trimmed = text.slice(s, e).replace(TRAILING_PUNCT, '');
  return [s, s + Math.max(trimmed.length, end - s)];
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly value: string;
}

export function rewriteReferences(
  ctx: RewriteContext,
  file: string,
  text: string
): RewriteResult {
  const edits: Edit[] = [];
  const heuristicFindings: Finding[] = [];
  const manual: Finding[] = [];
  let consumed = 0;
  for (const match of text.matchAll(ctx.needles)) {
    const at = match.index ?? 0;
    if (at < consumed) continue;
    const [start, end] = tokenBounds(text, at, at + match[0].length);
    consumed = end;
    const token = text.slice(start, end);
    const outcome = rewriteToken(ctx, file, token);
    if (outcome.kind === 'manual')
      manual.push({ file, line: lineAt(text, start), token });
    if (outcome.kind !== 'resolved' && outcome.kind !== 'heuristic') continue;
    if (outcome.value === token) continue;
    edits.push({ start, end, value: outcome.value });
    if (outcome.kind === 'heuristic') {
      heuristicFindings.push({
        file,
        line: lineAt(text, start),
        token,
        replacement: outcome.value,
      });
    }
  }
  let out = text;
  for (const edit of [...edits].reverse()) {
    out = `${out.slice(0, edit.start)}${edit.value}${out.slice(edit.end)}`;
  }
  return {
    text: out,
    edits: edits.length,
    heuristic: heuristicFindings,
    manual,
  };
}
