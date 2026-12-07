import { expect, mock, test } from 'bun:test';
import { registerUiAgentTools } from '@pkgs/ui-root-client-ts/render-application';

test('disposing during startup prevents lazy browser tooling registration', async () => {
  const registerTool = mock(() => Promise.resolve());
  Object.defineProperty(document, 'modelContext', {
    configurable: true,
    value: { registerTool },
  });
  try {
    registerUiAgentTools()();
    await import('@ui-sdk/solid/agent');
    expect(registerTool).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(document, 'modelContext');
  }
});
