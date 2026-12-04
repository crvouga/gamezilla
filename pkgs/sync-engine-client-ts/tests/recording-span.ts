import { expect } from 'bun:test';
import {
  type Span,
  type SpanContext,
  SpanStatusCode,
} from '@opentelemetry/api';

export class RecordingSpan implements Span {
  readonly name: string;
  readonly events: string[];

  constructor(name: string, events: string[]) {
    this.name = name;
    this.events = events;
  }

  spanContext(): SpanContext {
    return { traceId: '0'.repeat(32), spanId: '0'.repeat(16), traceFlags: 0 };
  }

  setAttribute(): this {
    return this;
  }

  setAttributes(): this {
    return this;
  }

  addEvent(): this {
    return this;
  }

  addLink(): this {
    return this;
  }

  addLinks(): this {
    return this;
  }

  setStatus(status: { code: number }): this {
    expect(status.code).toBe(SpanStatusCode.ERROR);
    return this;
  }

  updateName(): this {
    return this;
  }

  end(): void {
    this.events.push(`end:${this.name}`);
  }

  isRecording(): boolean {
    return true;
  }

  recordException(): void {
    this.events.push(`error:${this.name}`);
  }
}
