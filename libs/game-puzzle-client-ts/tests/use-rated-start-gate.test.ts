import { afterEach, expect, mock, test } from 'bun:test';
import { createRatedStartGate } from '@libs/game-puzzle-client-ts/use-rated-start-gate';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { createRoot, createSignal, flush } from 'solid-js';

const ALLOWED: Decision = { allowed: true, policyVersion: 'test' };
const DENIED: Decision = {
  allowed: false,
  reason: 'quota_exhausted',
  policyVersion: 'test',
};

let disposeGate: (() => void) | undefined;
afterEach(() => {
  disposeGate?.();
  disposeGate = undefined;
});

function mountGate(permission: Decision, loading = false) {
  const [can, setPermission] = createSignal(permission);
  const [isLoading, setLoading] = createSignal(loading);
  const consume = mock(async () => DENIED);
  const gate = createRoot((dispose) => {
    disposeGate = dispose;
    return createRatedStartGate(
      { can, isLoading, consume },
      createHarnessClock()
    );
  });
  flush();
  return { gate, setPermission, setLoading, consume };
}

test('clears a guest denial after permissions finish loading and allow a fresh start', async () => {
  const { gate, setPermission, setLoading, consume } = mountGate(DENIED);
  expect(await gate.start('puzzle-1')).toBe(false);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setLoading(true);
  setPermission(ALLOWED);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setLoading(false);
  flush();
  expect(gate.denial()).toBeNull();
  consume.mockResolvedValueOnce(ALLOWED);
  expect(await gate.start('puzzle-2')).toBe(true);
});

test('clears a denial recorded while an allowed permission sample is still loading', async () => {
  const { gate, setLoading } = mountGate(ALLOWED, true);
  expect(await gate.start('puzzle-1')).toBe(false);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setLoading(false);
  flush();
  expect(gate.denial()).toBeNull();
});

test('clears a denial when a known permission changes from denied to allowed', async () => {
  const { gate, setPermission } = mountGate(DENIED);
  expect(await gate.start('puzzle-1')).toBe(false);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setPermission(ALLOWED);
  flush();
  expect(gate.denial()).toBeNull();
});

test('keeps a consume denial while permissions remain known and allowed', async () => {
  const { gate, setPermission } = mountGate(ALLOWED);
  expect(await gate.start('puzzle-1')).toBe(false);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setPermission({ ...ALLOWED, remaining: 1 });
  flush();
  expect(gate.denial()).toBe(DENIED);
});

test('keeps a consume denial through a loading cycle when the permission stays allowed', async () => {
  const { gate, setLoading } = mountGate(ALLOWED);
  expect(await gate.start('puzzle-1')).toBe(false);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setLoading(true);
  flush();
  expect(gate.denial()).toBe(DENIED);

  setLoading(false);
  flush();
  expect(gate.denial()).toBe(DENIED);
});
