import styles from '@pkgs/game-ui-client-ts/game-menu-screen/game-menu-screen.module.css';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { ChevronRightIcon } from '@pkgs/ui-root-client-ts/icons';
import type { MainMenuItem } from '@pkgs/ui-root-client-ts/main-menu-item-row';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For } from 'solid-js';
import { GameTile, type GameTileMotif } from '../game-tile/index';

export type GameMenuChoice = Pick<
  MainMenuItem,
  'key' | 'title' | 'caption' | 'dataSet'
> & {
  icon: IconComponent;
  onClick: () => void;
};

export type GameMenuScreenProps = {
  /** Stable screen identifier rendered as `data-screen`. */
  screenId: string;
  /** The game's name. */
  title: JSX.Element;
  /** The game's picture. */
  motif: GameTileMotif;
  /** One line under the name: what the game is. */
  subtitle?: JSX.Element | undefined;
  /** Destinations in display order, all with equal visual emphasis. */
  choices: readonly GameMenuChoice[];
  dataSet?: ComponentDataSet | undefined;
};

function ChoiceTile(props: { choice: GameMenuChoice }): JSX.Element {
  const confirmNavigation = useConfirmNavigation();
  const cue = useUiCue();
  const Artwork = dynamic(() => props.choice.icon);
  return (
    <SdkButton
      type="button"
      class={`${styles['tile']} clickable clickableTint`}
      onClick={() => {
        cue('forward');
        confirmNavigation(props.choice.onClick);
      }}
      {...dataAttrs({ component: 'GameMenuChoice', ...props.choice.dataSet })}
    >
      <Artwork size="2xl" />
      <span class={`${styles['words']} text textHeading`}>
        {props.choice.title}
      </span>
      <span class={styles['chevron']} aria-hidden="true">
        <ChevronRightIcon size="md" />
      </span>
    </SdkButton>
  );
}

/** A centered game identity followed by every destination in the game's order. */
export function GameMenuScreen(props: GameMenuScreenProps): JSX.Element {
  return (
    <EmbeddedScreen
      screenId={props.screenId}
      width="menu"
      dataSet={{ component: 'GameMenuScreen', ...props.dataSet }}
    >
      <header class={styles['hero']} data-layout="hero">
        <GameTile motif={props.motif} size="hero" />
        <h1 class="text textTitle min-w-0 break-words">{props.title}</h1>
      </header>
      <ul class={styles['grid']}>
        <For each={props.choices}>
          {(choice) => (
            <li class={styles['item']}>
              <ChoiceTile choice={choice} />
            </li>
          )}
        </For>
      </ul>
    </EmbeddedScreen>
  );
}
