import { expect, mock, test } from 'bun:test';
import { renderApplication } from '@pkgs/ui-root-client-ts/render-application';

test('rendering without browser tool support does not load the agent', () => {
  const defer = mock(
    (load: () => Promise<typeof import('@ui-sdk/solid/agent')>) => ({ load })
  );
  const dispose = renderApplication(
    () => 'ready',
    document.createElement('div'),
    defer
  );
  try {
    expect(defer).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

test('browser tools only register while the application is mounted', async () => {
  const registerTool = mock(
    (_tool: unknown, options: { signal: AbortSignal }) =>
      Promise.resolve(options.signal)
  );
  Object.defineProperty(document, 'modelContext', {
    configurable: true,
    value: { registerTool },
  });
  try {
    const agent = import('@ui-sdk/solid/agent');
    const defer = mock(() => ({ load: () => agent }));
    const host = document.createElement('div');
    renderApplication(() => 'ready', host, defer)();
    await agent;
    expect(registerTool).not.toHaveBeenCalled();

    const dispose = renderApplication(() => 'ready', host, defer);
    try {
      await agent;
      expect(defer).toHaveBeenCalledTimes(2);
      expect(registerTool).toHaveBeenCalled();
      expect(registerTool.mock.calls[0]?.[1].signal.aborted).toBe(false);
    } finally {
      dispose();
    }
    expect(registerTool.mock.calls[0]?.[1].signal.aborted).toBe(true);
  } finally {
    Reflect.deleteProperty(document, 'modelContext');
  }
});
