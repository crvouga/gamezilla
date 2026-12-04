import { expect, test } from 'bun:test';
import { syncAgentCommands } from './sync-agent-commands';

test('checked-in tree has no agent instruction files', () => {
  expect(syncAgentCommands(true)).toEqual({ errors: [], drift: [] });
});
