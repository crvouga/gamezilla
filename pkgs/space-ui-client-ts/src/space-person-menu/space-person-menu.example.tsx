import { SPACE_PERSON_CAPABILITIES } from '@pkgs/space-ui-client-ts/space-person-actions';
import { SpacePeople } from '@pkgs/space-ui-client-ts/space-person-menu/space-people';
import type { SpacePerson } from '@pkgs/space-ui-client-ts/space-types';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import type { JSX } from '@solidjs/web';
import { SpaceStoryViewpointSession } from '../../storybook/fixtures/space-example-frame';
import {
  type SpaceStoryViewpoint,
  spaceStoryViewpoint,
} from '../../storybook/fixtures/space-story-viewpoint';

const PERSON = { kind: 'person' } as const;

const PEOPLE: readonly SpacePerson[] = [
  { ...PERSON, id: 'you', name: 'ana', initials: 'A', you: true, host: true },
  {
    ...PERSON,
    id: 'bob',
    name: 'bob',
    initials: 'B',
    tintKey: 'bob',
    status: 'notReady',
  },
  { id: 'bot-1', kind: 'bot', name: 'Bot 1', status: 'ready' },
  { id: 'seat', kind: 'openSeat', name: 'Open seat' },
];

function peopleFor(viewpoint: SpaceStoryViewpoint): readonly SpacePerson[] {
  if (viewpoint.seat === 'host') return PEOPLE;
  return PEOPLE.map((person) =>
    person.kind === 'person' ? { ...person, host: person.id === 'bob' } : person
  );
}

export default function SpacePersonMenuExample(props: {
  viewpoint?: SpaceStoryViewpoint | undefined;
  onPersonAction: (personId: string, action: string) => void;
  onInvite: () => void;
}): JSX.Element {
  const viewpoint = () => props.viewpoint ?? spaceStoryViewpoint('host');
  return (
    <ExampleRoot minHeight="md">
      <ExampleSection title="Press a person for what you can do">
        <SpaceStoryViewpointSession viewpoint={viewpoint()}>
          <div
            class="box h-28 border-y border-border"
            data-space-viewpoint={viewpoint().id}
          >
            <SpacePeople
              people={peopleFor(viewpoint())}
              can={viewpoint().can}
              phase="settingUp"
              capabilities={SPACE_PERSON_CAPABILITIES}
              onPersonAction={(id, action) => props.onPersonAction(id, action)}
              onInvite={() => props.onInvite()}
            />
          </div>
        </SpaceStoryViewpointSession>
      </ExampleSection>
    </ExampleRoot>
  );
}
