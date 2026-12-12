import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  type SpaceFeedItem,
  spaceFeedPeople,
} from '@libs/spaces-shared-ts/space-feed';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { SpaceActivityTone } from '@pkgs/space-ui-client-ts/space-types';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  ActivityIcon,
  BotIcon,
  CheckCheckIcon,
  CheckIcon,
  DoorOpenIcon,
  FlagIcon,
  Gamepad2Icon,
  LogOutIcon,
  MoonIcon,
  PlayIcon,
  PowerIcon,
  SquarePenIcon,
  UserPlusIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { TimelineTone } from '@pkgs/ui-root-client-ts/list';
import { type Accessor, createMemo } from 'solid-js';
import { useGamesRegistry } from './games-registry-context';
import { useSpacePeople } from './use-space-people';

export type SpaceFeedLine = {
  readonly text: string;
  readonly icon: IconComponent;
  readonly tone: TimelineTone;
  readonly pill: SpaceActivityTone;
};

function line(
  text: string,
  icon: IconComponent,
  tone: TimelineTone,
  pill: SpaceActivityTone
): SpaceFeedLine {
  return { text, icon, tone, pill };
}

type Who = (id: string | null) => string;
type Words = (item: SpaceFeedItem) => SpaceFeedLine | null;

function usePeopleWords(who: Who): Words {
  const { t } = useLingui();
  return ({ event }) => {
    switch (event.kind) {
      case 'joined': {
        const name = who(event.personId);
        return line(t`${name} joined`, DoorOpenIcon, 'success', 'arrival');
      }
      case 'left': {
        const name = who(event.personId);
        return line(t`${name} left`, LogOutIcon, 'warning', 'departure');
      }
      case 'removed': {
        const name = who(event.personId);
        const by = who(event.byId);
        return line(
          t`${by} removed ${name}`,
          LogOutIcon,
          'warning',
          'departure'
        );
      }
      case 'away': {
        const name = who(event.personId);
        return line(t`${name} stepped away`, MoonIcon, 'neutral', 'departure');
      }
      case 'back': {
        const name = who(event.personId);
        return line(t`${name} is back`, ActivityIcon, 'neutral', 'arrival');
      }
      default:
        return null;
    }
  };
}

function useSpaceChangeWords(
  who: Who,
  gameName: (id: string) => string
): Words {
  const { t } = useLingui();
  return ({ event, actorId }) => {
    const by = who(actorId);
    switch (event.kind) {
      case 'renamed': {
        const title = event.title;
        return line(
          t`${by} renamed the space to ${title}`,
          SquarePenIcon,
          'info',
          'game'
        );
      }
      case 'ended':
        return line(t`The space stopped`, PowerIcon, 'warning', 'ending');
      case 'game-chosen': {
        if (event.game === null)
          return line(
            t`${by} cleared the game`,
            Gamepad2Icon,
            'neutral',
            'game'
          );
        const game = gameName(event.game);
        return line(t`${by} chose ${game}`, Gamepad2Icon, 'brand', 'game');
      }
      default:
        return null;
    }
  };
}

function useGameSetupWords(who: Who): Words {
  const { t } = useLingui();
  return ({ event }) => {
    switch (event.kind) {
      case 'game-created': {
        const name = who(event.personId);
        return line(
          event.bot
            ? t`${name} set up a game against a bot`
            : t`${name} set up a game`,
          event.bot ? BotIcon : Gamepad2Icon,
          'brand',
          'game'
        );
      }
      case 'game-invited': {
        const name = who(event.personId);
        const by = who(event.byId);
        return line(
          t`${by} invited ${name} to the game`,
          UserPlusIcon,
          'info',
          'game'
        );
      }
      case 'game-seated': {
        const name = who(event.personId);
        return line(t`${name} took a seat`, UserPlusIcon, 'neutral', 'game');
      }
      case 'game-ready': {
        const name = who(event.personId);
        return line(
          event.ready ? t`${name} is ready` : t`${name} is not ready`,
          event.ready ? CheckIcon : XIcon,
          'neutral',
          'game'
        );
      }
      case 'game-started':
        return line(t`The game started`, PlayIcon, 'success', 'game');
      default:
        return null;
    }
  };
}

function useGamePlayWords(who: Who): Words {
  const { t } = useLingui();
  return ({ event }) => {
    switch (event.kind) {
      case 'game-move': {
        const name = event.personId === null ? t`A bot` : who(event.personId);
        const move = event.move;
        return line(t`${name} played ${move}`, Gamepad2Icon, 'neutral', 'game');
      }
      case 'game-draw-offered': {
        const name = who(event.personId);
        return line(
          t`${name} offered a draw`,
          CheckCheckIcon,
          'neutral',
          'game'
        );
      }
      case 'game-ended': {
        const winner = event.winnerIds[0];
        if (event.draw)
          return line(
            t`The game ended in a draw`,
            CheckCheckIcon,
            'neutral',
            'game'
          );
        if (winner === undefined || event.winnerIds.length > 1)
          return line(t`The game ended`, FlagIcon, 'neutral', 'game');
        const name = who(winner);
        return line(t`${name} won the game`, FlagIcon, 'success', 'game');
      }
      case 'game-cancelled':
        return line(t`The game was cancelled`, XIcon, 'warning', 'game');
      default:
        return null;
    }
  };
}

export function useSpaceFeedWordsFor(
  who: Who,
  gameName: (id: string) => string
): (item: SpaceFeedItem) => SpaceFeedLine {
  const { t } = useLingui();
  const tellings = [
    usePeopleWords(who),
    useSpaceChangeWords(who, gameName),
    useGameSetupWords(who),
    useGamePlayWords(who),
  ];
  return (item) => {
    for (const telling of tellings) {
      const told = telling(item);
      if (told !== null) return told;
    }
    return line(t`Something happened`, ActivityIcon, 'neutral', 'game');
  };
}

export function useSpaceFeedWords(
  items: Accessor<readonly SpaceFeedItem[]>
): (item: SpaceFeedItem) => SpaceFeedLine {
  const { t } = useLingui();
  const myId = useMyId();
  const games = useGamesRegistry();
  const ids = createMemo(() => [
    ...new Set(items().flatMap((item) => spaceFeedPeople(item))),
  ]);
  const people = useSpacePeople(ids);
  const names = createMemo(
    () => new Map(people().map((person) => [person.id, person.name]))
  );
  const who = (id: string | null): string => {
    if (id === null) return t`Someone`;
    if (id === myId()) return t`You`;
    return names().get(id) ?? t`Someone`;
  };
  const gameName = (id: string): string =>
    games.find((game) => game.id === id)?.title ?? id;
  return useSpaceFeedWordsFor(who, gameName);
}
