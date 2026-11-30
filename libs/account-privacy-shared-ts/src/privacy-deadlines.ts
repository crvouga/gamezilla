import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { OutboxSendCtx } from '@pkgs/outbox-shared-ts/types';
import { type PrivacyRequestDue, privacyRequestDue } from './messages';

const DAY_MS = 86_400_000;

export const ERASE_WITHIN_MS = 30 * DAY_MS;

export const ERASE_AHEAD_OF_DEADLINE_MS = DAY_MS;

export const EXPORT_READY_WITHIN_MS = DAY_MS;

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
