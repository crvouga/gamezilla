import type { HarnessChromeKind } from './node';
import { coerceHarnessChromeKind } from './node';

export const DEBUGGER_VIEW_IDS = [
  'ui',
  'db',
  'events',
  'commands',
  'topics',
  'routes',
] as const;

export type DebuggerViewId = (typeof DEBUGGER_VIEW_IDS)[number];

const VIEW_ALIASES: Readonly<Record<string, DebuggerViewId>> = {
  html: 'ui',
  sqlite: 'db',
  logs: 'events',
};

export const VIEWS_BY_KIND: Readonly<
  Record<HarnessChromeKind, readonly DebuggerViewId[]>
> = {
  client: ['ui'],
  lb: ['routes', 'events'],
  server: ['db', 'events', 'commands'],
  events: ['events', 'topics'],
  room: ['db', 'events'],
};

export const DEFAULT_VIEW_BY_KIND: Readonly<
  Record<HarnessChromeKind, DebuggerViewId>
> = {
  client: 'ui',
  lb: 'routes',
  server: 'db',
  events: 'events',
  room: 'db',
};

export type ViewsForKindOptions = {
  readonly hasCommands?: boolean;
  readonly hasTopics?: boolean;
};

export function aliasDebuggerView(raw: string): string {
  return VIEW_ALIASES[raw] ?? raw;
}

function isDebuggerViewId(value: string): value is DebuggerViewId {
  return DEBUGGER_VIEW_IDS.some((view) => view === value);
}

export function coerceDebuggerView(
  kind: string,
  raw: string | null | undefined
): DebuggerViewId {
  const chrome = coerceHarnessChromeKind(kind);
  const aliased = aliasDebuggerView(raw ?? '');
  const allowed = VIEWS_BY_KIND[chrome];
  if (isDebuggerViewId(aliased) && allowed.includes(aliased)) return aliased;
  return DEFAULT_VIEW_BY_KIND[chrome];
}

export function defaultViewForKind(kind: HarnessChromeKind): DebuggerViewId {
  return DEFAULT_VIEW_BY_KIND[kind];
}

export function viewsForKind(
  kind: HarnessChromeKind,
  options?: ViewsForKindOptions
): readonly DebuggerViewId[] {
  const chrome = coerceHarnessChromeKind(kind);
  const all = VIEWS_BY_KIND[chrome];
  return all.filter((view) => {
    if (view === 'commands' && options?.hasCommands === false) return false;
    if (view === 'topics' && options?.hasTopics === false) return false;
    return true;
  });
}
