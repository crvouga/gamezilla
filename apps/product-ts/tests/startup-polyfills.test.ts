import { expect, test } from 'bun:test';

// regression: buffer-polyfill-in-startup-chunk
test('the product startup does not install a Buffer polyfill', async () => {
  const host = globalThis as { Buffer?: unknown };
  const native = host.Buffer;
  delete host.Buffer;
  try {
    await import('../src/polyfill-entry');
    expect(host.Buffer).toBeUndefined();
  } finally {
    host.Buffer = native;
  }
});
