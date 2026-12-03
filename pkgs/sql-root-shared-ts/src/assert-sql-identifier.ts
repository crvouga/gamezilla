import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const SQL_IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SQL_PREFIX_REGEX = /^([A-Za-z_][A-Za-z0-9_]*\.)?$/;

export function assertSqlIdentifier(
  value: unknown,
  message = 'Invalid SQL identifier',
  context?: Record<string, unknown>
): asserts value is string {
  assert.string(value, message, context);
  assert.ok(value.length > 0, message, { ...context, value });
  assert.ok(value.length <= 64, message, { ...context, value });
  assert.ok(SQL_IDENTIFIER_REGEX.test(value), message, { ...context, value });
}

export function assertSqlPrefix(
  value: unknown,
  message = 'Invalid SQL identifier prefix (must be empty or "<identifier>.")',
  context?: Record<string, unknown>
): asserts value is string {
  assert.string(value, message, context);
  assert.ok(value.length <= 65, message, { ...context, value });
  assert.ok(SQL_PREFIX_REGEX.test(value), message, { ...context, value });
}
