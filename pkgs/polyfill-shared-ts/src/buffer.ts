import { Buffer as BufferImpl } from 'buffer/index.js';

type BufferSlot = { Buffer?: unknown };

export function polyfillBuffer(): void {
  const g: BufferSlot = globalThis;
  if (typeof g.Buffer !== 'undefined') {
    return;
  }
  g.Buffer = BufferImpl;

  if (typeof global !== 'undefined') {
    const gg: BufferSlot = global;
    if (gg !== g && typeof gg.Buffer === 'undefined') {
      gg.Buffer = BufferImpl;
    }
  }
}
