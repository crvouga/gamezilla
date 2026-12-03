import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For, Match, Show, Switch } from 'solid-js';
import {
  type SpaceGameFit,
  spaceGameFit,
  spaceGameFitDimmed,
} from '../space-game-fit';
import type { SpaceGame, SpaceRole } from '../space-types';
import styles from './space-launcher.module.css';

export type SpaceLauncherProps = {
  /** The host picks; a guest suggests. */
  role: SpaceRole;
  /** The host's name, in a guest's status line and the host's tile. */
  hostName: string;
  /** How many people are in the space, for each game's fit. */
  present: number;
  /** Every game, one tile each, in the order given. */
  games: readonly SpaceLauncherGame[];
  /** A guest sees the tile the host is on (its `key`). */
  lookingAt?: string | undefined;
  /** The host picked a game: open its setup. */
  onChoose?: ((key: string) => void) | undefined;
  /**
   * A guest suggested a game to the host. Unset where guests cannot
   * suggest: their tiles only show, and no line offers it.
   */
  onSuggest?: ((key: string) => void) | undefined;
  /** `data-testid`s for harness bindings. */
  testIds?: { status?: string | undefined } | undefined;
  dataSet?: ComponentDataSet | undefined;
};

function useCopy(props: SpaceLauncherProps) {
  const { t } = useLingui();
  const host = () => props.role === 'host';
  const suggests = () => props.onSuggest !== undefined;
  const choosing = () =>
    props.hostName === ''
      ? t`The host is choosing a game`
      : t`${props.hostName} is choosing a game`;
  const picking = () =>
    props.present === 1
      ? t`Pick a game`
      : t`Pick a game for ${props.present} players`;
  const guestHint = () =>
    suggests()
      ? t`You'll join as soon as it starts. Tap a game to suggest it.`
      : t`You'll join as soon as it starts.`;
  const guestFoot = () =>
    suggests()
      ? t`Only the host starts a game. Dimmed games don't fit ${props.present} players.`
      : t`Only the host starts a game.`;
  return {
    status: () => (host() ? picking() : choosing()),
    hint: () =>
      host()
        ? t`Choose one to set it up. You'll pick its mode and any bots next.`
        : guestHint(),
    section: () => (host() || !suggests() ? t`Games` : t`Suggest a game`),
    foot: () => (host() ? '' : guestFoot()),
  };
}

const FIT_ORDER: Readonly<Record<SpaceGameFit['kind'], number>> = {
  fits: 0,
  bots: 1,
  tooMany: 2,
  solo: 3,
  needs: 4,
};

function orderedGames(
  games: readonly SpaceLauncherGame[],
  present: number,
  viewer: SpaceRole
): SpaceLauncherGame[] {
  const rank = (game: SpaceLauncherGame): number =>
    FIT_ORDER[spaceGameFit(game.players, present, viewer).kind];
  return [...games].sort((a, b) => rank(a) - rank(b));
}

/**
 * `SpaceLauncher` -- the stage while the host chooses a game: a status
 * line, then a responsive grid of game icons with centered labels.
 * It looks the same for every game, so it is not a template; modes,
 * variants and head counts live in each game's own setup.
 *
 * Tiles expose their fit to assistive technology (`Needs 4`, `Solo`); a game
 * too few people are here for is dimmed. With more people than a game
 * seats, the rest watch. The `role` decides the rest:
 *
 * - `host`: tiles are selectable (`onChoose`); a guest's suggestion is
 *   marked on its tile (`ana suggested`); when bots can fill seats the tile
 *   says so (`4 · add 2 bots`).
 * - `guest`: tapping suggests (`onSuggest`); the tile the host is on
 *   (`lookingAt`) is ringed and says `bob is looking`; the guest's own
 *   suggestion reads `You suggested` and is pressed. Without `onSuggest`
 *   a guest's tiles only show.
 */
export function SpaceLauncher(props: SpaceLauncherProps): JSX.Element {
  const copy = useCopy(props);
  const mode = useLayoutMode();
  const press = (key: string): (() => void) | undefined => {
    const pressed = props.role === 'host' ? props.onChoose : props.onSuggest;
    return pressed === undefined ? undefined : () => pressed(key);
  };
  return (
    <div
      class={styles['stage']}
      data-role={props.role}
      data-layout={mode()}
      {...dataAttrs({ component: 'SpaceLauncher', ...props.dataSet })}
    >
      <section class={styles['status']}>
        <h2 class="text textTitle" data-testid={props.testIds?.status}>
          {copy.status()}
        </h2>
        <p class={`text textBody ${styles['muted']} ${styles['hint']}`}>
          <Show when={props.role === 'guest'}>
            <Spinner size="sm" decorative />
          </Show>
          <span>{copy.hint()}</span>
        </p>
      </section>
      <section class={styles['games']} aria-label={copy.section()}>
        <div class={styles['grid']}>
          <For
            each={orderedGames(
              props.games,
              props.present,
              props.role === 'guest' && props.onSuggest === undefined
                ? 'host'
                : props.role
            )}
          >
            {(game) => (
              <SpaceLauncherTile
                game={game}
                role={props.role}
                present={props.present}
                hostName={props.hostName}
                looking={props.role === 'guest' && props.lookingAt === game.key}
                onPress={press(game.key)}
              />
            )}
          </For>
        </div>
        <Show when={props.games.length > 0 && copy.foot() !== ''}>
          <p class={`text textCaption ${styles['foot']}`}>{copy.foot()}</p>
        </Show>
      </section>
    </div>
  );
}

export type SpaceLauncherGame = Pick<
  SpaceGame,
  'key' | 'name' | 'motif' | 'players'
> & {
  suggestedBy?: { name: string; you?: boolean | undefined } | undefined;
  testId?: string | undefined;
};

export function useFitWords(): (
  fit: SpaceGameFit,
  present?: number,
  guest?: boolean
) => string {
  const { t } = useLingui();
  const counts = (values: readonly number[]): string => {
    const first = values[0] ?? 1;
    const last = values.at(-1) ?? first;
    if (values.length === 1) {
      return first === 1 ? t`Solo` : t`${first} players`;
    }
    if (last - first === values.length - 1) return t`${first}–${last} players`;
    if (values.length === 2) return t`${first} or ${last}`;
    return t`${values.join(', ')} players`;
  };
  const playersAndBots = (present: number, bots: number): string => {
    if (present === 1)
      return bots === 1 ? t`1 player + 1 bot` : t`1 player + ${bots} bots`;
    return bots === 1
      ? t`${present} players + 1 bot`
      : t`${present} players + ${bots} bots`;
  };
  const watch = (n: number): string => t`${n} watching`;
  return (fit, present, guest) => {
    if (fit.kind === 'fits') return counts(fit.counts);
    if (fit.kind === 'solo')
      return present === undefined || present < 2
        ? t`Solo`
        : t`Solo · ${watch(present - 1)}`;
    if (fit.kind === 'tooMany')
      return present === undefined
        ? t`Up to ${fit.max}`
        : t`${fit.max} players · ${watch(present - fit.max)}`;
    if (fit.kind === 'needs') return t`Needs ${fit.target}`;
    if (guest === true || present === undefined)
      return t`${fit.target} players`;
    return playersAndBots(present, fit.bots);
  };
}

function TileMark(props: {
  game: SpaceLauncherGame;
  fit: SpaceGameFit;
  present: number;
  guest: boolean;
  looking: boolean;
  hostName: string;
}): JSX.Element {
  const { t } = useLingui();
  const fitWords = useFitWords();
  return (
    <Switch
      fallback={
        <span class={`text textCaption ${styles['fit']}`}>
          {fitWords(props.fit, props.present, props.guest)}
        </span>
      }
    >
      <Match when={props.looking}>
        <span class={`text textLabel ${styles['looking']}`}>
          {t`${props.hostName} is looking`}
        </span>
      </Match>
      <Match when={props.game.suggestedBy}>
        {(by) => (
          <Badge
            size="sm"
            intent="brand"
            tone="subtle"
            label={
              by().you === true ? t`You suggested` : t`${by().name} suggested`
            }
          />
        )}
      </Match>
    </Switch>
  );
}

function useCuedPress(press: () => (() => void) | undefined): () => void {
  const cue = useUiCue();
  return () => {
    const run = press();
    if (run === undefined) return;
    cue('press');
    run();
  };
}

/**
 * One launcher card: the game's board as its face, then its name and one
 * line under it (its fit with the room, a suggestion, or where the host
 * is). A game too few people are here for is dimmed and says why. The host
 * can still pick it (its own choices find or invite the players); a guest
 * cannot suggest it.
 */
export function SpaceLauncherTile(props: {
  game: SpaceLauncherGame;
  role: SpaceRole;
  present: number;
  hostName: string;
  /** The host is on this tile (shown to a guest). */
  looking: boolean;
  /** Pressing does something for this viewer: unset, the tile only shows. */
  onPress: (() => void) | undefined;
}): JSX.Element {
  const watching = () => props.role === 'guest' && props.onPress === undefined;
  const fit = () =>
    spaceGameFit(
      props.game.players,
      props.present,
      watching() ? 'host' : props.role
    );
  const dimmed = () => !watching() && spaceGameFitDimmed(fit());
  const pressed = () =>
    props.game.suggestedBy?.you === true ? 'true' : 'false';
  const press = () => {
    if (props.role === 'guest' && dimmed()) return undefined;
    return props.onPress;
  };
  const onClick = useCuedPress(press);
  return (
    <SdkButton
      type="button"
      class={styles['tile']}
      data-game={props.game.key}
      data-testid={props.game.testId}
      data-dimmed={String(dimmed())}
      data-looking={String(props.looking)}
      aria-disabled={press() === undefined ? 'true' : undefined}
      aria-pressed={props.role === 'guest' ? pressed() : undefined}
      onClick={onClick}
    >
      <span class={styles['art']}>
        <GameTile motif={props.game.motif} size="cover" />
      </span>
      <span class={styles['words']}>
        <span class={`text textBodyBold ${styles['name']}`}>
          {props.game.name}
        </span>
        <TileMark
          game={props.game}
          fit={fit()}
          present={props.present}
          guest={props.role === 'guest' && !watching()}
          looking={props.looking}
          hostName={props.hostName}
        />
      </span>
    </SdkButton>
  );
}
