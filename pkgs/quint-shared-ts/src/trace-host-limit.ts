/**
 * The host proved it cannot take step `step` of the trace (a host limit).
 * The trace ends there: it neither agrees nor disagrees with the model, so
 * the runner passes it and records no verdict, as it does a Gherkin scenario
 * a host limit cuts short.
 */
export class TraceHostLimit extends Error {
  constructor(
    readonly step: number,
    readonly reason: string,
    options?: { readonly cause?: unknown }
  ) {
    super(reason, options);
    this.name = 'TraceHostLimit';
  }
}
