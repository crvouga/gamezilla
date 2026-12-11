import { emitBusinessEvent } from './business-event';
import { defineEvent } from './event-contract';

export const LAYOUT_STABILITY_EVENT = defineEvent({
  name: 'browser.layout.observed',
  version: 1,
  owner: 'browser',
  description:
    'A layout shift on a page, or a page whose layout shifts cannot be measured.',
  delivery: 'best_effort',
  attributes: {
    'layout.status': {
      type: 'string',
      required: true,
      values: ['shifted', 'unmeasured'],
    },
    'layout.shift': { type: 'number', required: false, minimum: 0 },
    'layout.element': { type: 'string', required: false },
    'layout.state': { type: 'string', required: false },
    'layout.trigger': { type: 'string', required: false },
  },
});

type LayoutObservation =
  | { readonly status: 'unmeasured'; readonly reason: string }
  | {
      readonly status: 'shifted';
      readonly value: number;
      readonly element: string;
      readonly state: string;
      readonly trigger: string;
    };

const TEXT_LIMIT = 256;

export function recordLayoutObservation(
  observation: LayoutObservation,
  id: string,
  now: () => number
): void {
  emitBusinessEvent(
    LAYOUT_STABILITY_EVENT,
    observation.status === 'unmeasured'
      ? {
          'layout.status': 'unmeasured',
          'layout.state': observation.reason.slice(0, TEXT_LIMIT),
        }
      : {
          'layout.status': 'shifted',
          'layout.shift': observation.value,
          'layout.element': observation.element.slice(-TEXT_LIMIT),
          'layout.state': observation.state.slice(0, TEXT_LIMIT),
          'layout.trigger': observation.trigger.slice(0, TEXT_LIMIT),
        },
    { id, occurredAtMs: Math.round(now()) }
  );
}
