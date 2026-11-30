import { parseHubFrame } from '@pkgs/pubsub-websocket-shared-ts/wire';

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Keep sync metadata, never query parameters, row contents or mutation arguments. */
export function syncRequestEvidence(path: string, body: string | undefined) {
  try {
    const value = record(JSON.parse(body ?? '{}'));
    const items = path.endsWith('/query')
      ? value['queries']
      : path.endsWith('/mutations')
        ? value['mutations']
        : [];
    return Array.isArray(items)
      ? items.map((item) => String(record(item)['name'])).slice(0, 64)
      : [];
  } catch {
    return [];
  }
}

function rowCounts(tables: unknown) {
  if (tables === null || typeof tables !== 'object') return {};
  return Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => [
      table,
      Array.isArray(rows)
        ? {
            total: rows.length,
            live: rows.filter((row) => !record(row)['deleted_at']).length,
          }
        : { total: 0, live: 0 },
    ])
  );
}

export function syncResponseEvidence(path: string, body: string) {
  try {
    const value = record(JSON.parse(body));
    const responses = value['responses'];
    if (path.endsWith('/query') && Array.isArray(responses))
      return responses.map((raw) => {
        const response = record(raw);
        return {
          status: response['status'],
          checkpoint: response['checkpoint'],
          tables: rowCounts(response['tables']),
        };
      });
    const verdicts = value['verdicts'];
    if (path.endsWith('/mutations') && Array.isArray(verdicts))
      return {
        verdicts: verdicts.map((verdict) => ({
          status: record(verdict)['status'],
          code: record(verdict)['code'],
        })),
        topics: Object.keys(record(value['topicPushSeqs'])),
      };
  } catch {
    // Non-JSON errors already have their HTTP status in the network log.
  }
  return undefined;
}

/** Only a received push's metadata; never its rows' contents or a credential. */
export function pushFrameEvidence(payload: string) {
  try {
    const frame = parseHubFrame(payload);
    if (frame === null || frame.op !== 'msg') return undefined;
    const topic = frame.topic;
    if (!/^(room|user|account|space)[:/][a-zA-Z0-9:_/-]+$/.test(topic))
      return undefined;
    const message = record(JSON.parse(frame.data));
    return {
      topic,
      pushSeq: message['pushSeq'],
      checkpoint: message['checkpoint'],
      tables: message['tables'],
      rows: rowCounts(message['rows']),
    };
  } catch {
    return undefined;
  }
}
