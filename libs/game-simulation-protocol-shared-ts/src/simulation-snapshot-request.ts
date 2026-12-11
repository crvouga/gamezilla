import { createMessageNamespace } from '@pkgs/message-shared-ts/message';

const simulation = createMessageNamespace('game-simulation');

export const RequestSimulationSnapshot = simulation(
  'request',
  (value): value is { version: 1 } =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.prototype.propertyIsEnumerable.call(value, 'version') &&
    Object.keys(value).length === 1 &&
    'version' in value &&
    value.version === 1
);
