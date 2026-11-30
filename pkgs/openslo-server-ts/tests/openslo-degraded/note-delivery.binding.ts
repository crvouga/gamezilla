import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { deliveryMeasures, NOW_MS } from '../openslo/delivery-product';

bindObjectives({
  spec: 'note-delivery',
  measure: deliveryMeasures({
    burst: { fromMs: NOW_MS - 8 * 3_600_000, toMs: NOW_MS },
  }),
  nowMs: () => NOW_MS,
});
