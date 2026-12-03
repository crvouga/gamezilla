import { SpacePersonAvatar } from '@libs/spaces-client-ts/space-person-view';
import {
  AVERY,
  JORDAN,
  MORGAN,
  ROBIN,
} from '@libs/spaces-client-ts/spaces-story.example';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

export const STORY_TABLE_PEOPLE = {
  white: AVERY,
  black: JORDAN,
  red: MORGAN,
  blue: ROBIN,
} as const satisfies Record<GameSide, { readonly name: string }>;

export function storyTableName(side: GameSide): string {
  return STORY_TABLE_PEOPLE[side].name;
}

export function StoryTableAvatar(props: {
  readonly side: GameSide;
  readonly size: AvatarSizeName;
}): JSX.Element {
  return (
    <SpacePersonAvatar
      person={STORY_TABLE_PEOPLE[props.side]}
      size={props.size}
    />
  );
}
