import {
  accessAfterPayment,
  paymentAccessDue,
} from '@libs/billing-shared-ts/payment-access';
import {
  createServiceRecorder,
  type ServiceRecorder,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';

/** Judges each confirmed payment once, when its access check falls due. */
export function registerPaymentAccessCheck(
  registry: OutboxConsumerRegistry,
  service: () => ServiceRecorder = createServiceRecorder
): void {
  registry.register({
    id: 'billing-payment-access',
    on: paymentAccessDue,
    handler: async (ctx, payload) => {
      service().record(
        'access-after-payment',
        await accessAfterPayment(ctx.tx, payload)
      );
    },
  });
}
