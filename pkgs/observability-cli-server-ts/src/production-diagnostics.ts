const traceLimit = 20;
const libraryList = /^[a-z0-9_, "$/-]{0,300}$/i;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};
}

export function safeName(value: unknown): string | null {
  return typeof value === 'string' && /^[a-z][a-z0-9_.-]{0,79}$/i.test(value)
    ? value
    : null;
}

export function safeLibraryList(value: unknown): string | null {
  return typeof value === 'string' && libraryList.test(value) ? value : null;
}

export function planetScaleTarget(identityJson: string): string {
  const identity = record(JSON.parse(identityJson));
  const organization = safeName(
    record(identity['external'])['planetscaleOrganization']
  );
  const namespace = safeName(record(identity['technical'])['namespace']);
  if (organization === null || namespace === null) {
    throw new Error('Invalid PlanetScale identity');
  }
  return `https://api.planetscale.com/v1/organizations/${organization}/databases/${namespace}-production-pg/branches/main`;
}

export function summarizeParameters(response: readonly unknown[]) {
  return response
    .map(record)
    .flatMap((parameter) => {
      const name = safeName(parameter['name']);
      if (name === null) return [];
      const preload =
        name === 'shared_preload_libraries' ||
        name === 'session_preload_libraries';
      const pgStat = name.startsWith('pg_stat_statements.');
      const overridden =
        parameter['value'] !== null &&
        parameter['value'] !== undefined &&
        parameter['value'] !== parameter['default_value'];
      if (!preload && !pgStat && !overridden) return [];
      return [
        {
          name,
          namespace: safeName(parameter['namespace']),
          overridden,
          restart: parameter['restart'] === true,
          internal: parameter['internal'] === true,
          requiresUpdate: typeof parameter['requires_update'] === 'string',
          ...(preload
            ? {
                value: safeLibraryList(parameter['value']),
                defaultValue: safeLibraryList(parameter['default_value']),
              }
            : {}),
        },
      ];
    })
    .slice(0, 100);
}

export function summarizeExtensions(response: readonly unknown[]) {
  return response
    .map(record)
    .flatMap((extension) => {
      const name = safeName(extension['name']);
      if (
        name === null ||
        (extension['enabled'] !== true && name !== 'pg_stat_statements')
      )
        return [];
      return [
        {
          name,
          enabled:
            typeof extension['enabled'] === 'boolean'
              ? extension['enabled']
              : null,
          canEnable: extension['can_enable'] === true,
          internal: extension['internal'] === true,
          requiresImage:
            record(extension['requirements'])['postgres_image_version'] != null,
        },
      ];
    })
    .slice(0, 100);
}

export function diagnosticsEnd(input: string, now: number): number {
  if (input === '') return Math.floor(now / 1000);
  const ms = Date.parse(input);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(input) ||
    !Number.isFinite(ms) ||
    new Date(ms).toISOString() !== input.replace('Z', '.000Z') ||
    ms > now ||
    ms < now - 7 * 24 * 60 * 60 * 1000
  ) {
    throw new Error('Tempo window end must be UTC within the past seven days');
  }
  return ms / 1000;
}

export function saveHangQueries(end: number) {
  return [300, 3600].flatMap((seconds) =>
    ['span:duration > 1s', 'span:status = error'].map((condition) => ({
      seconds,
      condition,
      params: new URLSearchParams({
        q: `{ resource."deployment.environment.name" = "prd" && span:name = "sync.batch.flush" && ${condition} }`,
        start: String(end - seconds),
        end: String(end),
        limit: String(traceLimit),
      }),
    }))
  );
}

export function summarizeTraceHits(response: unknown) {
  const traces = record(response)['traces'];
  if (!Array.isArray(traces)) throw new Error('Invalid Tempo search response');
  return {
    capped: traces.length >= traceLimit,
    traces: traces
      .slice(0, traceLimit)
      .map(record)
      .flatMap((trace) => {
        const id = trace['traceID'];
        const start = trace['startTimeUnixNano'];
        const durationMs = trace['durationMs'];
        if (typeof id !== 'string' || !/^[a-f0-9]{32}$/i.test(id)) return [];
        return [
          {
            id,
            startTimeUnixNano:
              typeof start === 'string' && /^\d{1,20}$/.test(start)
                ? start
                : null,
            durationMs:
              typeof durationMs === 'number' && Number.isFinite(durationMs)
                ? durationMs
                : null,
          },
        ];
      }),
  };
}

export function summarizeIndexMetadata(name: string, comment: string | null) {
  if (comment === null || !name.startsWith('autoidx_')) return null;
  try {
    const meta = record(JSON.parse(comment));
    if (meta['name'] !== name) return null;
    const deprecatedAt = meta['deprecatedAt'];
    const usageAtDeprecation = meta['usageAtDeprecation'];
    return {
      deprecatedAt:
        typeof deprecatedAt === 'number' && Number.isSafeInteger(deprecatedAt)
          ? deprecatedAt
          : null,
      usageAtDeprecation:
        typeof usageAtDeprecation === 'number' &&
        Number.isSafeInteger(usageAtDeprecation)
          ? usageAtDeprecation
          : null,
    };
  } catch {
    return null;
  }
}
