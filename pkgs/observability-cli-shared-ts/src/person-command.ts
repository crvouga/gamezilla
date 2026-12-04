import type {
  IdentityResolver,
  ResolvedIdentity,
} from '@pkgs/observability-root-shared-ts/identity-resolver';
import { parseLocalClock } from '@pkgs/observability-root-shared-ts/local-clock';
import { DEFAULT_SLOW_MS } from '@pkgs/observability-root-shared-ts/person-timeline';
import { findPersonTrouble } from '@pkgs/observability-root-shared-ts/person-trouble';
import type { TraceStore } from '@pkgs/observability-root-shared-ts/types';
import type { ObsArgs } from './args';
import { stringFlag } from './args';
import { FORMAT_HEADER } from './format';
import { HELP } from './help';
import { parseDuration } from './time';

const DIRECTORY_UNAVAILABLE = [
  FORMAT_HEADER,
  'identity directory unavailable; set OBS_READONLY_DATABASE_URL to a SELECT-only database role',
  'next: bun obs person --name "<name>" --at "6:33pm MST" --place "<place>"',
].join('\n');

type PersonContext = {
  readonly identityResolver?: IdentityResolver;
  readonly nowMs: number;
  readonly store: TraceStore;
};

type Reply = { readonly code: 0 | 1 | 2; readonly text: string };
type PeopleLookup = (asked: string) => Promise<readonly ResolvedIdentity[]>;
type TroubleOptions = Parameters<typeof findPersonTrouble>[2];
type TroubleReport = Awaited<ReturnType<typeof findPersonTrouble>>;

export async function personCommand(
  ctx: PersonContext,
  args: ObsArgs
): Promise<Reply> {
  const name = stringFlag(args, 'name') ?? args.operands[0];
  const at = stringFlag(args, 'at');
  if (name === undefined || at === undefined) return { code: 2, text: HELP };
  const resolvePeople = peopleLookup(ctx.identityResolver);
  if (resolvePeople === undefined) {
    return { code: 2, text: DIRECTORY_UNAVAILABLE };
  }
  const options = troubleOptions(args, ctx.nowMs, name, at);
  if (options === undefined) return { code: 2, text: HELP };
  const report = await findPersonTrouble(ctx.store, { resolvePeople }, options);
  if (report.unavailable) return { code: 2, text: DIRECTORY_UNAVAILABLE };
  return replyFor(args, report);
}

function peopleLookup(
  resolver: IdentityResolver | undefined
): PeopleLookup | undefined {
  const resolvePeople = resolver?.resolvePeople;
  if (resolver === undefined || resolvePeople === undefined) return undefined;
  return (asked) => resolvePeople.call(resolver, asked);
}

function troubleOptions(
  args: ObsArgs,
  nowMs: number,
  name: string,
  at: string
): TroubleOptions | undefined {
  const windowMs = parseDuration(stringFlag(args, 'window') ?? '30m');
  const slowMs = slowThreshold(args);
  if (windowMs === undefined || slowMs === undefined) return undefined;
  const place = stringFlag(args, 'place');
  const source = stringFlag(args, 'source');
  return {
    name,
    at: clockText(at, stringFlag(args, 'timezone'), nowMs),
    nowMs,
    windowMs,
    slowMs,
    ...(args.flags['all'] === true ? { all: true } : {}),
    ...(place === undefined ? {} : { place }),
    ...(source === undefined ? {} : { sourceFlag: source }),
  };
}

function replyFor(args: ObsArgs, report: TroubleReport): Reply {
  if (args.flags['json'] === true && report.data !== undefined) {
    return {
      code: report.code,
      text: JSON.stringify(
        { format: FORMAT_HEADER, data: report.data },
        null,
        2
      ),
    };
  }
  return { code: report.code, text: report.text };
}

function slowThreshold(args: ObsArgs): number | undefined {
  const text = stringFlag(args, 'slow-ms');
  if (text === undefined) return DEFAULT_SLOW_MS;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function clockText(
  at: string,
  zone: string | undefined,
  nowMs: number
): string {
  if (zone === undefined || parseLocalClock(at, nowMs) !== undefined) return at;
  return `${at} ${zone}`;
}
