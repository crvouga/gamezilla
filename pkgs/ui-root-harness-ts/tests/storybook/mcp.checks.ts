import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../storybook/browser-test';

type RpcResult = {
  protocolVersion?: string;
  tools?: { name: string }[];
  isError?: boolean;
  content?: { type: string; text?: string }[];
};

function isRpcEnvelope(
  value: unknown
): value is { jsonrpc: string; error?: unknown; result?: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'jsonrpc' in value &&
    typeof value.jsonrpc === 'string'
  );
}

function isRpcResult(value: unknown): value is RpcResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    (!('content' in value) || Array.isArray(value.content)) &&
    (!('tools' in value) || Array.isArray(value.tools))
  );
}

function rpcResult(text: string): RpcResult {
  const data =
    text
      .split('\n')
      .find((line) => line.startsWith('data: '))
      ?.slice(6) ?? text;
  const payload: unknown = JSON.parse(data);
  if (!isRpcEnvelope(payload))
    throw new Error(`Not a JSON-RPC envelope: ${data}`);
  expect(payload.jsonrpc).toBe('2.0');
  expect(payload.error).toBeUndefined();
  expect(payload.result).toBeDefined();
  if (!isRpcResult(payload.result))
    throw new Error(`Malformed JSON-RPC result: ${data}`);
  return payload.result;
}

async function openMcpSession(request: APIRequestContext) {
  const headers: Record<string, string> = {
    accept: 'application/json, text/event-stream',
  };
  const init = await request.post('/mcp', {
    headers,
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'design-system-verification', version: '1' },
      },
    },
  });
  expect(init.ok(), await init.text()).toBe(true);
  expect(rpcResult(await init.text()).protocolVersion).toBe('2025-03-26');
  const session = init.headers()['mcp-session-id'];
  if (session) headers['mcp-session-id'] = session;
  headers['mcp-protocol-version'] = '2025-03-26';
  const ready = await request.post('/mcp', {
    headers,
    data: { jsonrpc: '2.0', method: 'notifications/initialized' },
  });
  expect(ready.ok()).toBe(true);
  return headers;
}

test('agents can initialize MCP and discover its actual tools', async ({
  request,
}) => {
  const headers = await openMcpSession(request);
  const list = await request.post('/mcp', {
    headers,
    data: { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
  });
  expect(list.ok()).toBe(true);
  const listed = rpcResult(await list.text());
  expect((listed.tools ?? []).map((tool) => tool.name)).toContain(
    'stories-preview'
  );
  const preview = await request.post('/mcp', {
    headers,
    data: {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'stories-preview',
        arguments: {
          stories: [{ storyId: 'components-inputs-button--interactive' }],
        },
      },
    },
  });
  expect(preview.ok()).toBe(true);
  const result = rpcResult(await preview.text());
  expect(result.isError).not.toBe(true);
  expect((result.content ?? []).length).toBeGreaterThan(0);
  expect(
    (result.content ?? [])
      .filter((item) => item.type === 'text')
      .map((item) => item.text)
      .join('\n')
  ).toContain('components-inputs-button--interactive');
});
