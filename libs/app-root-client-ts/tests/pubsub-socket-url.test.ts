import { expect, test } from 'bun:test';
import { pubsubSocketUrl } from '@libs/app-env-client-ts/create-client-pubsub';

test('the synced live-update path opens on the API origin the device uses', () => {
  expect(pubsubSocketUrl('/api/pubsub', 'https://app.example.test')).toBe(
    'wss://app.example.test/api/pubsub'
  );
  expect(pubsubSocketUrl('/api/pubsub', 'http://127.0.0.1:8787/')).toBe(
    'ws://127.0.0.1:8787/api/pubsub'
  );
  expect(
    pubsubSocketUrl('wss://elsewhere.test/api/pubsub', 'https://app.test')
  ).toBe('wss://elsewhere.test/api/pubsub');
});
