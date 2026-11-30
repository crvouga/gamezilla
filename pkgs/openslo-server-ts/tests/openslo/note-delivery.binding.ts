import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { deliveryMeasures, NOW_MS } from './delivery-product';

bindObjectives({
  spec: 'note-delivery',
  measure: deliveryMeasures(),
  nowMs: () => NOW_MS,
});
