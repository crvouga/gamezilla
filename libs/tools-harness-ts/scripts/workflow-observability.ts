// @io-wall-ok locale
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { isJsonRecord, type JsonRecord } from './json-fields';

export type FailedTestTrace = {
  readonly file?: string;
  readonly packageName?: string;
  readonly spanId: string;
  readonly summary: string;
  readonly testId: string;
  readonly traceId: string;
};

function record(value: unknown): JsonRecord | undefined {
  return isJsonRecord(value) ? value : undefined;
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseSpan(line: string): JsonRecord | undefined {
  try {
    return record(JSON.parse(line));
  } catch {
    return undefined;
  }
}

function failureFromSpan(
  span: JsonRecord | undefined
): FailedTestTrace | undefined {
  const attributes = record(span?.['attributes']);
  const testId = string(attributes?.[ATTR.APP_TEST_ID]);
  const traceId = string(span?.['traceId']);
  const spanId = string(span?.['spanId']);
  if (
    span?.['name'] !== 'test.failure' ||
    span?.['status'] !== 'error' ||
    testId === undefined ||
    traceId === undefined ||
    spanId === undefined
  )
    return undefined;
  const file = string(attributes?.[ATTR.APP_TEST_FILE]);
  const packageName = string(attributes?.[ATTR.APP_TEST_PACKAGE]);
  return {
    testId,
    traceId,
    spanId,
    summary: string(span?.['statusMessage']) ?? 'test failed',
    ...(file === undefined ? {} : { file }),
    ...(packageName === undefined ? {} : { packageName }),
  };
}

export function failedTestTracesFromNdjson(text: string): FailedTestTrace[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      const failure = failureFromSpan(parseSpan(line));
      return failure === undefined ? [] : [failure];
    });
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function failedTestTraceMarkdown(
  failures: readonly FailedTestTrace[],
  runId: string
): string {
  if (failures.length === 0) return '';
  const unique = [
    ...new Map(
      failures.map((failure) => [
        `${failure.traceId}:${failure.spanId}`,
        failure,
      ])
    ).values(),
  ].sort((left, right) => left.testId.localeCompare(right.testId));
  const lines = [
    '### Queryable test failures',
    '',
    'The runner correlated these failures from Bun JUnit without a rerun:',
    '',
  ];
  for (const failure of unique) {
    const location = [failure.packageName, failure.file]
      .filter((value): value is string => value !== undefined)
      .join(' / ');
    lines.push(`#### ${failure.testId}`);
    if (location !== '') lines.push(`- location: \`${location}\``);
    lines.push(`- failure: ${failure.summary.replaceAll('\n', ' ')}`);
    lines.push(`- trace: \`${failure.traceId}\``);
    lines.push(`- span: \`${failure.spanId}\``);
    lines.push('');
    lines.push('```sh');
    lines.push(
      `gh run download ${runId} -p 'observability-traces-*' -D artifacts`
    );
    lines.push(
      `bun obs test ${shellQuote(failure.testId)} --source artifacts --last-failure`
    );
    lines.push(`bun obs trace ${failure.traceId} --source artifacts`);
    lines.push(
      `bun obs span ${failure.traceId} ${failure.spanId} --source artifacts`
    );
    lines.push('```', '');
  }
  return lines.join('\n');
}
