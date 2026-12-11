import { emitBusinessEvent } from './business-event';
import { defineEvent } from './event-contract';

export const WEB_VITAL_EVENT = defineEvent({
  name: 'browser.performance.measured',
  version: 1,
  owner: 'browser',
  description: 'A final Web Vital measurement for a page lifecycle.',
  delivery: 'best_effort',
  attributes: {
    'web_vital.name': {
      type: 'string',
      required: true,
      values: ['inp', 'lcp', 'cls'],
    },
    'web_vital.value': { type: 'number', required: true, minimum: 0 },
    'web_vital.unit': { type: 'string', required: true, values: ['ms', '1'] },
  },
});

export function recordWebVital(
  input: {
    readonly name: 'inp' | 'lcp' | 'cls';
    readonly value: number;
    readonly id: string;
  },
  now: () => number
): void {
  emitBusinessEvent(
    WEB_VITAL_EVENT,
    {
      'web_vital.name': input.name,
      'web_vital.value': input.value,
      'web_vital.unit': input.name === 'cls' ? '1' : 'ms',
    },
    { id: `${input.name}:${input.id}`, occurredAtMs: now() }
  );
}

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
