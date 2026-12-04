import type { AttributeRule, EventContract } from './event-contract';

export function eventCompatibilityErrors(
  previous: EventContract,
  next: EventContract
): readonly string[] {
  const errors: string[] = [];
  if (previous.name !== next.name) errors.push('Event name changed');
  if (previous.owner !== next.owner) errors.push('Event owner changed');
  if (next.version < previous.version) errors.push('Event version decreased');
  if (next.version > previous.version) return errors;
  if (previous.delivery !== next.delivery)
    errors.push('Delivery requirement changed without a new version');
  for (const [key, rule] of Object.entries(previous.attributes))
    errors.push(
      ...attributeCompatibilityErrors(key, rule, next.attributes[key])
    );
  for (const [key, rule] of Object.entries(next.attributes)) {
    if (rule.required === true && previous.attributes[key]?.required !== true)
      errors.push(`Required attribute added: ${key}`);
  }
  return errors;
}

function attributeCompatibilityErrors(
  key: string,
  rule: AttributeRule,
  updated: AttributeRule | undefined
): readonly string[] {
  if (updated === undefined || updated.type !== rule.type)
    return [`Attribute removed or retyped: ${key}`];
  const errors: string[] = [];
  if (rule.required === true && updated.required !== true)
    errors.push(`Required attribute weakened: ${key}`);
  if (minimumNarrowed(rule, updated))
    errors.push(`Attribute minimum narrowed: ${key}`);
  if (vocabularyNarrowed(rule, updated))
    errors.push(`Attribute vocabulary narrowed: ${key}`);
  return errors;
}

function minimumNarrowed(rule: AttributeRule, updated: AttributeRule): boolean {
  return (updated.minimum ?? -Infinity) > (rule.minimum ?? -Infinity);
}

function vocabularyNarrowed(
  rule: AttributeRule,
  updated: AttributeRule
): boolean {
  const kept = updated.values;
  if (kept === undefined) return false;
  return (
    rule.values === undefined ||
    rule.values.some((value) => !kept.includes(value))
  );
}
