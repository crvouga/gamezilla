// @io-wall-ok

import type { ConnectionBill, DatabaseLinkSummary } from './database-link';

export const PRODUCTION_DATABASE = {
  sessions: 10,
  waitMs: 15_000,
  roundTripMs: 3,
} as const;

export const REQUEST_BUDGET = {
  roundTrips: 180,
  roundTripsInOneHold: 100,
} as const;

function describe(bill: ConnectionBill): string {
  return `${String(bill.roundTrips)} round trips, ${String(bill.longestHoldRoundTrips)} in its longest hold (${String(Math.round(bill.longestHoldMs))} ms) — ${bill.statements.map((text) => text.slice(0, 60)).join(' | ')}`;
}

export function profileOf(summary: DatabaseLinkSummary, top = 3): string {
  return [...summary.bills]
    .sort((a, b) => b.roundTrips - a.roundTrips)
    .slice(0, top)
    .map(
      (bill) =>
        `${String(bill.roundTrips)} round trips:\n${bill.statements.map((text, at) => `  ${String(at + 1).padStart(3)}  ${text}`).join('\n')}`
    )
    .join('\n\n');
}

export type DatabaseVerdict = {
  readonly ok: boolean;
  readonly violations: readonly string[];
  readonly costliest: readonly string[];
};

export function databaseVerdict(summary: DatabaseLinkSummary): DatabaseVerdict {
  const violations: string[] = [];
  if (summary.refused > 0)
    violations.push(
      `${String(summary.refused)} request(s) waited ${String(PRODUCTION_DATABASE.waitMs)} ms for a pooled session and were refused: "Timed out while waiting for an open slot in the pool."`
    );
  for (const bill of summary.bills) {
    if (bill.roundTrips > REQUEST_BUDGET.roundTrips)
      violations.push(
        `a request sent ${String(bill.roundTrips)} statements (budget ${String(REQUEST_BUDGET.roundTrips)}): ${describe(bill)}`
      );
    else if (bill.longestHoldRoundTrips > REQUEST_BUDGET.roundTripsInOneHold)
      violations.push(
        `a request held a pooled session for ${String(bill.longestHoldRoundTrips)} statements (budget ${String(REQUEST_BUDGET.roundTripsInOneHold)}): ${describe(bill)}`
      );
  }
  const costliest = [...summary.bills]
    .sort((a, b) => b.roundTrips - a.roundTrips)
    .slice(0, 8)
    .map(describe);
  return { ok: violations.length === 0, violations, costliest };
}
