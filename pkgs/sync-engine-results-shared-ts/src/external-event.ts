export type ExternalEvent = {
  readonly source: string;
  readonly eventId: string;
  readonly orderKey: string | null;
  readonly payload: string;
  readonly attempts: number;
};

export type ExternalEventOutcome =
  | { readonly kind: 'done' }
  | { readonly kind: 'defer'; readonly retryAfterMs: number };

export type ExternalEventHandler = (
  event: ExternalEvent
) => Promise<ExternalEventOutcome>;
