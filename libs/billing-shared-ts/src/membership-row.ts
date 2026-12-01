export type MembershipRow = {
  readonly status: string | null;
  readonly price_key: string | null;
  readonly current_period_end: string | null;
  readonly cancel_at_period_end: number | boolean | null;
  readonly credit_cents?: number | string | null;
  readonly confirmed_at: string | null;
};
