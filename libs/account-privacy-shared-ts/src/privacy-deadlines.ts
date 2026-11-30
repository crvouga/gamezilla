import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { OutboxSendCtx } from '@pkgs/outbox-shared-ts/types';
import { type PrivacyRequestDue, privacyRequestDue } from './messages';

const DAY_MS = 86_400_000;

/** Ordinary personal data is erased within 30 days of confirmed deletion. */
export const ERASE_WITHIN_MS = 30 * DAY_MS;

/**
 * Erasure starts a day before its deadline, so a background round that runs
 * a little late still keeps the promise rather than missing it every time.
 */
export const ERASE_AHEAD_OF_DEADLINE_MS = DAY_MS;

/** An export is ready within 24 hours of asking. */
export const EXPORT_READY_WITHIN_MS = DAY_MS;

/** Schedules the one judgement of whether a privacy request was kept on time. */
export async function schedulePrivacyRequestDue(
  ctx: OutboxSendCtx,
  due: PrivacyRequestDue
): Promise<void> {
  await new Outbox(ctx).send({
    id: ctx.env.createId(),
    message: privacyRequestDue(due),
    availableAt: new Date(due.deadlineAtMs),
  });
}
