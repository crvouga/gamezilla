import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  createMessageNamespace,
  isMessageEnvelope,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';

export type MatchSimulationControl = {
  readonly spaceId: string;
  readonly clientId: string;
  readonly token: string;
};

const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

export const SubmitMatchSimulationInput = createMessageNamespace(
  'match-simulation'
)(
  'input',
  (
    value
  ): value is MatchSimulationControl & {
    readonly input: ReturnType<typeof SubmitSimulationInput>;
  } =>
    isPlainRecord(value) &&
    nonempty(value['spaceId']) &&
    nonempty(value['clientId']) &&
    nonempty(value['token']) &&
    isMessageEnvelope(value['input']) &&
    SubmitSimulationInput.is(value['input'])
);
