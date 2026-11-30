import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import type {
  Trace,
  TraceRef,
  TraceStore,
} from '@pkgs/observability-root-shared-ts/types';
import type { ObsArgs } from './args';
import { stringFlag } from './args';
import { narratedTrace } from './format';

const DETAIL_LIMIT = 10;

function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function sourceFlags(args: ObsArgs): string {
  return ['source', 'env']
    .flatMap((key) => {
      const value = stringFlag(args, key);
      return value === undefined ? [] : [` --${key} ${quote(value)}`];
    })
    .join('');
}

function contextValues(trace: Trace, keys: readonly string[]): string {
  const values = trace.spans.flatMap((span) =>
    keys.flatMap((key) => {
      const value = span.attributes[key];
      return typeof value === 'string' && value.length > 0
        ? [value.replace(/[\r\n\t]/g, ' ').slice(0, 200)]
        : [];
    })
  );
  return [...new Set(values)].join(', ') || 'not recorded';
}

function detail(trace: Trace, args: ObsArgs): string {
  return [
    `failure: ${trace.traceId}`,
    `environment: ${contextValues(trace, [ATTR.DEPLOYMENT_ENVIRONMENT_NAME])}`,
    `build: ${contextValues(trace, [ATTR.APP_BUILD_SHA, ATTR.SERVICE_VERSION])}`,
    `service: ${contextValues(trace, [ATTR.SERVICE_NAME])}`,
    `journey/route: ${contextValues(trace, [ATTR.APP_TEST_ID, ATTR.HTTP_ROUTE, ATTR.APP_MUTATION_NAME])}`,
    narratedTrace(trace, 18),
    `next: bun obs trace ${quote(trace.traceId)}${sourceFlags(args)}`,
  ].join('\n');
}

/** Bounded evidence, never an estimate of all failures or affected people. */
export async function failureReport(
  ctx: { readonly store: TraceStore },
  args: ObsArgs,
  refs: readonly TraceRef[]
): Promise<string[]> {
  const failed = refs.filter((ref) => ref.errorCount > 0);
  const details = await Promise.all(
    failed.slice(0, DETAIL_LIMIT).map(async (ref) => {
      const trace = await ctx.store.getTrace(ref.traceId);
      return trace === null
        ? `failure: ${ref.traceId}\nevidence unavailable; next: bun obs trace ${quote(ref.traceId)}${sourceFlags(args)}`
        : detail(trace, args);
    })
  );
  return [
    `impact: ${failed.length} recorded failed traces; affected people unknown`,
    'scope: returned traces in the printed source and UTC range; not a production total',
    ...details,
    ...(failed.length > DETAIL_LIMIT
      ? [
          `details capped at ${DETAIL_LIMIT}; remaining trace ids are listed above`,
        ]
      : []),
  ];
}
