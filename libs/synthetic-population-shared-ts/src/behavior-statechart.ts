import { setup } from 'xstate';

export const BEHAVIOR_EVENTS = [
  'START',
  'AUTHENTICATED',
  'BROWSE',
  'HOST',
  'JOIN',
  'WAIT',
  'MATCH',
  'TURN',
  'MOVE',
  'ACKNOWLEDGED',
  'READY',
  'COMPLETE',
  'RECOVER',
  'RESTORED',
  'LOG_OUT',
  'STOP',
  'FAIL',
] as const;

type BehaviorEvent = { type: (typeof BEHAVIOR_EVENTS)[number] };

// Type carrier only: xstate reads `types` for its event type and never reads
// the value at runtime, so the first event name is a harmless placeholder.
const behaviorEventType: BehaviorEvent = { type: BEHAVIOR_EVENTS[0] };

export const behaviorStatechart = setup({
  types: {
    events: behaviorEventType,
  },
}).createMachine({
  id: 'synthetic-user',
  initial: 'offline',
  on: { FAIL: '.recovering', RECOVER: '.recovering', STOP: '.offline' },
  states: {
    offline: { on: { START: 'authenticating', RECOVER: 'recovering' } },
    authenticating: { on: { AUTHENTICATED: 'browsing' } },
    browsing: {
      on: {
        HOST: 'hosting',
        JOIN: 'joining',
        WAIT: 'matchmaking',
        MATCH: 'playing',
        LOG_OUT: 'loggingOut',
      },
    },
    hosting: {
      initial: 'opening',
      states: {
        opening: { on: { READY: 'ready', BROWSE: '#synthetic-user.browsing' } },
        ready: {},
      },
      on: {
        WAIT: 'matchmaking',
        MATCH: 'playing',
        LOG_OUT: 'loggingOut',
        BROWSE: 'browsing',
      },
    },
    joining: {
      on: {
        BROWSE: 'browsing',
        MATCH: 'playing',
        WAIT: 'matchmaking',
        LOG_OUT: 'loggingOut',
      },
    },
    matchmaking: {
      on: { MATCH: 'playing', BROWSE: 'browsing', LOG_OUT: 'loggingOut' },
    },
    playing: {
      initial: 'observing',
      states: {
        observing: { on: { TURN: 'choosing' } },
        choosing: { on: { MOVE: 'awaitingAcknowledgement' } },
        awaitingAcknowledgement: { on: { ACKNOWLEDGED: 'observing' } },
      },
      on: { COMPLETE: 'postGame' },
    },
    postGame: {
      on: {
        WAIT: 'matchmaking',
        BROWSE: 'browsing',
        MATCH: 'playing',
        LOG_OUT: 'loggingOut',
      },
    },
    recovering: {
      on: {
        RESTORED: 'browsing',
        MATCH: 'playing',
        WAIT: 'matchmaking',
        START: 'authenticating',
      },
    },
    loggingOut: { on: { STOP: 'offline' } },
  },
});
