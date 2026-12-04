import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import {
  dict,
  type Guard,
  isJsonRecord,
  list,
  literal,
  oneOf,
  optional,
  parseShape,
  shape,
  text,
} from './wire-shape';

const planChangeShape = shape({
  address: text,
  mode: oneOf(['managed', 'data']),
  type: text,
  change: shape({ actions: list(text) }),
  action_reason: optional(text),
});

const planShape = shape({
  resource_changes: optional(list(planChangeShape)),
  variables: optional(dict(isJsonRecord)),
  restore_drill: optional(literal(true)),
});

export const isPlanJson: Guard<PlanJson> = (value): value is PlanJson =>
  planShape(value);

export function parsePlanJson(stdout: string, what: string): PlanJson {
  return parseShape(isPlanJson, JSON.parse(stdout), what);
}
