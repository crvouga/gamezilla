import type {
  Meter,
  MeterProvider,
  Attributes as MetricAttributes,
} from '@opentelemetry/api';

function unusedInstrument(): never {
  throw new Error('metric instrument is not used by this test');
}

function stringAttributes(
  attributes: MetricAttributes | undefined
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attributes ?? {}).map(([key, value]) => [key, String(value)])
  );
}

export function recordingMeterProvider(
  onAdd: (instrument: string, attributes: Record<string, string>) => void
): MeterProvider {
  const meter = {
    createCounter: (name: string) => ({
      add: (_: number, attributes?: MetricAttributes) =>
        onAdd(name, stringAttributes(attributes)),
    }),
    createHistogram: () => ({ record: () => undefined }),
    createUpDownCounter: () => ({ add: () => undefined }),
    createObservableCounter: unusedInstrument,
    createObservableGauge: () => ({
      addCallback: () => undefined,
      removeCallback: () => undefined,
    }),
    createObservableUpDownCounter: unusedInstrument,
    createGauge: () => ({ record: () => undefined }),
    addBatchObservableCallback: unusedInstrument,
    removeBatchObservableCallback: unusedInstrument,
  } satisfies Meter;
  return { getMeter: () => meter } satisfies MeterProvider;
}
