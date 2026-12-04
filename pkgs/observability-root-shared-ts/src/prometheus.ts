import { isObjectValue } from './normalize';

export type PrometheusFetch = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export type PrometheusOptions = {
  readonly baseUrl: string;
  readonly user: string;
  readonly token: string;
  readonly fetch: PrometheusFetch;
  readonly maxResponseBytes?: number;
};

export type InstantSample = {
  readonly labels: Readonly<Record<string, string>>;
  readonly value: number;
};

export type SampledSeries = {
  readonly labels: Readonly<Record<string, string>>;
  readonly points: readonly { readonly atMs: number; readonly value: number }[];
};

export type PrometheusClient = {
  instant(query: string, atMs: number): Promise<readonly InstantSample[]>;
  series(query: string, atMs: number): Promise<readonly SampledSeries[]>;
};

const API_SUFFIX = '/api/prom';
const DEFAULT_MAX_BYTES = 1_048_576;
const EXCERPT = 240;

export class PrometheusQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrometheusQueryError';
  }
}

export function createPrometheusClient(
  options: PrometheusOptions
): PrometheusClient {
  const base = options.baseUrl.trim().replace(/\/+$/, '');
  if (!base.startsWith('https://') && !base.startsWith('http://')) {
    throw new PrometheusQueryError(
      `The Prometheus URL must be an http(s) origin ending ${API_SUFFIX}, got "${options.baseUrl}"`
    );
  }
  if (!base.endsWith(API_SUFFIX)) {
    throw new PrometheusQueryError(
      `The Prometheus URL must end with ${API_SUFFIX} (Mimir's Prometheus API), got "${options.baseUrl}"`
    );
  }
  if (options.user.trim() === '' || options.token.trim() === '') {
    throw new PrometheusQueryError(
      'The Prometheus user and read token must both be set'
    );
  }
  const authorization = `Basic ${btoa(`${options.user}:${options.token}`)}`;
  const limit = options.maxResponseBytes ?? DEFAULT_MAX_BYTES;
  const ask = async (query: string, atMs: number): Promise<string> => {
    const response = await post({
      ...options,
      url: `${base}/api/v1/query`,
      authorization,
      body: new URLSearchParams({
        query,
        time: (atMs / 1000).toFixed(3),
      }).toString(),
    });
    const text = await readBounded(response, limit);
    if (!response.ok) throw rejected(response.status, text);
    return text;
  };
  return {
    async instant(query, atMs) {
      return samples(await ask(query, atMs));
    },
    async series(query, atMs) {
      return matrix(await ask(query, atMs));
    },
  };
}

type PostInput = PrometheusOptions & {
  readonly url: string;
  readonly authorization: string;
  readonly body: string;
};

async function post(input: PostInput): Promise<Response> {
  try {
    return await input.fetch(input.url, {
      method: 'POST',
      headers: {
        authorization: input.authorization,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: input.body,
    });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new PrometheusQueryError(
      `Prometheus did not answer (${reason}); check OBS_PROMETHEUS_URL and that the stack is reachable`
    );
  }
}

function rejected(status: number, text: string): PrometheusQueryError {
  const hint = hintFor(status);
  return new PrometheusQueryError(
    `Prometheus answered ${String(status)}${hint}: ${text.slice(0, EXCERPT)}`
  );
}

function hintFor(status: number): string {
  if (status === 401 || status === 403) {
    return ' (OBS_PROMETHEUS_USER or the read token OBS_TEMPO_TOKEN is wrong, or the token lacks metrics:read)';
  }
  if (status === 404) {
    return ' (OBS_PROMETHEUS_URL must be the Mimir Prometheus API origin ending /api/prom)';
  }
  if (status === 422 || status === 400) {
    return ' (the query was refused; it may select too many series or too long a range)';
  }
  return '';
}

function oversized(limit: number): PrometheusQueryError {
  return new PrometheusQueryError(
    `Prometheus answered more than ${String(limit)} bytes; narrow the query`
  );
}

async function readBounded(response: Response, limit: number): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  try {
    return await readChunks(reader, limit);
  } catch (cause) {
    await reader.cancel().catch(() => undefined);
    throw cause;
  } finally {
    reader.releaseLock();
  }
}

async function readChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limit: number
): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let read = 0; read <= limit; read++) {
    const next = await reader.read();
    if (next.done) return decodeChunks(chunks, size);
    size += next.value.byteLength;
    if (size > limit) throw oversized(limit);
    chunks.push(next.value);
  }
  throw oversized(limit);
}

function decodeChunks(chunks: readonly Uint8Array[], size: number): string {
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

function jsonAnswer(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new PrometheusQueryError(
      `Prometheus answered something that is not JSON: ${text.slice(0, EXCERPT)}`
    );
  }
}

function objectOrEmpty(value: unknown): Record<string, unknown> {
  return isObjectValue(value) ? value : {};
}

function resultOf(text: string, resultType: 'vector' | 'matrix'): unknown[] {
  const answer = objectOrEmpty(jsonAnswer(text));
  if (answer['status'] !== 'success') {
    throw new PrometheusQueryError(
      `Prometheus reported ${String(answer['errorType'] ?? 'an error')}: ${String(answer['error'] ?? 'no detail')}`
    );
  }
  const data = objectOrEmpty(answer['data']);
  if (data['resultType'] !== resultType) {
    throw new PrometheusQueryError(
      `Prometheus answered a ${String(data['resultType'])}, not ${resultType === 'vector' ? 'an instant vector' : 'a range of samples'}`
    );
  }
  const result = data['result'];
  if (!Array.isArray(result)) {
    throw new PrometheusQueryError(
      `Prometheus answered a ${resultType} without a list`
    );
  }
  return result;
}

function samples(text: string): readonly InstantSample[] {
  return resultOf(text, 'vector').map(readSample);
}

function matrix(text: string): readonly SampledSeries[] {
  return resultOf(text, 'matrix').map(readSeries);
}

function readSeries(item: unknown): SampledSeries {
  const entry = objectOrEmpty(item);
  const values = entry['values'];
  if (!Array.isArray(values)) {
    throw new PrometheusQueryError(
      'Prometheus answered a series without its samples'
    );
  }
  return {
    labels: labelsOf(entry['metric']),
    points: values.map(readPoint),
  };
}

function readPoint(pair: unknown): { atMs: number; value: number } {
  const [at, raw] = Array.isArray(pair) ? pair : [];
  if (typeof at !== 'number' || typeof raw !== 'string') {
    throw new PrometheusQueryError(
      'Prometheus answered a sample without a time and a value'
    );
  }
  return { atMs: Math.round(at * 1000), value: sampleNumber(raw) };
}

function readSample(item: unknown): InstantSample {
  const entry = objectOrEmpty(item);
  const pair = entry['value'];
  const raw = Array.isArray(pair) ? pair[1] : undefined;
  if (typeof raw !== 'string') {
    throw new PrometheusQueryError(
      'Prometheus answered a sample without a value'
    );
  }
  return { labels: labelsOf(entry['metric']), value: sampleNumber(raw) };
}

function labelsOf(value: unknown): Readonly<Record<string, string>> {
  if (!isObjectValue(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  );
}

function sampleNumber(raw: string): number {
  if (raw === '+Inf') return Number.POSITIVE_INFINITY;
  if (raw === '-Inf') return Number.NEGATIVE_INFINITY;
  return Number(raw);
}
