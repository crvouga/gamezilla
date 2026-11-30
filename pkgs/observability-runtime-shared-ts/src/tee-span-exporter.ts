import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace-base';

type Outcome = { code: 0 | 1; error?: Error };

/** Hands every export to each exporter; it fails when any of them does. */
export class TeeSpanExporter implements SpanExporter {
  constructor(private readonly exporters: readonly SpanExporter[]) {}

  export(spans: ReadableSpan[], resultCallback: (result: Outcome) => void) {
    const outcomes = this.exporters.map(
      (exporter) =>
        new Promise<Outcome>((resolve) => exporter.export(spans, resolve))
    );
    void Promise.all(outcomes).then((results) =>
      resultCallback(results.find((result) => result.code !== 0) ?? { code: 0 })
    );
  }

  async forceFlush(): Promise<void> {
    await Promise.all(
      this.exporters.map((exporter) => exporter.forceFlush?.())
    );
  }

  async shutdown(): Promise<void> {
    await Promise.all(this.exporters.map((exporter) => exporter.shutdown()));
  }
}
