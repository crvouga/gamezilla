import type {
  SpacePerson,
  SpacePersonStatus,
  SpacePhase,
} from '../../src/space-types';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export const SPACE_EXAMPLE_HOST_NAME = 'bob';

export function spaceExampleViewerId(role: SpaceStoryViewpoint): string {
  return role === 'host' ? 'bob' : 'you';
}

function statusOf(
  phase: SpacePhase,
  host: boolean,
  ready: boolean
): SpacePersonStatus | undefined {
  if (phase === 'choosing') return host ? 'choosing' : 'watching';
  if (phase === 'settingUp') {
    if (host) return 'settingUp';
    return ready ? 'ready' : 'notReady';
  }
  return undefined;
}

export type SpaceExamplePeopleOptions = {
  role: SpaceStoryViewpoint;
  phase: SpacePhase;
  bots?: number | undefined;
  ready?: boolean | undefined;
  openSeat?: boolean | undefined;
  muted?: boolean | undefined;
};

export function spaceExamplePeople(
  options: SpaceExamplePeopleOptions
): readonly SpacePerson[] {
  const viewer = spaceExampleViewerId(options.role);
  const people: SpacePerson[] = [
    { id: 'bob', kind: 'person', name: 'bob', initials: 'B', tintKey: 'bob' },
    {
      id: 'you',
      kind: 'person',
      name: 'ana',
      initials: 'A',
      tintKey: 'ana',
      muted: options.muted,
    },
  ];
  for (let n = 1; n <= (options.bots ?? 0); n++) {
    people.push({ id: `bot-${n}`, kind: 'bot', name: `Bot ${n}` });
  }
  if (options.openSeat === true) {
    people.push({ id: 'seat-open', kind: 'openSeat', name: 'Open seat' });
  }
  return people.map((person) => {
    const host = person.id === 'bob';
    const ready = person.kind === 'bot' || options.ready === true;
    return {
      ...person,
      host,
      you: person.id === viewer,
      status:
        person.kind === 'openSeat'
          ? undefined
          : statusOf(options.phase, host, ready),
    };
  });
}
