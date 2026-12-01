import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { GameActions, GameSection } from '../game-section/index';
import styles from './game-setup-panel.module.css';

export type GameSetupPanelProps = {
  title: JSX.Element;
  description?: JSX.Element | undefined;
  children?: JSX.Element | undefined;
  actions?: JSX.Element | undefined;
  details?: JSX.Element | undefined;
  /**
   * What the person brings to the choice (their ratings), in the same card,
   * under the choices and commands past a hairline. One card, never two,
   * held to a form's measure beside nothing else (`GameLayout`).
   */
  aside?: JSX.Element | undefined;
  /**
   * With `aside`, wide: the card fills the game column, the choice and its
   * command the wider of its two columns, and the details a quiet row of
   * plain text across its foot, so a short choice (a search) fills the
   * column rather than a corner of it, with no card nested in the card.
   */
  detailsAcross?: boolean | undefined;
  /** Stretch to the foot of its column beside a wide board (`GameSection`). */
  fill?: boolean | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/** Choices followed by commands, then secondary options, for any game mode. */
export function GameSetupPanel(props: GameSetupPanelProps): JSX.Element {
  const aside = createScreenSlot(() => props.aside);
  return (
    <GameSection
      title={props.title}
      description={props.description}
      dataSet={{ component: 'GameSetupPanel', ...props.dataSet }}
      footer={props.details}
      fill={props.fill}
    >
      <Show
        when={aside.present()}
        fallback={
          <>
            {props.children}
            <GameActions>{props.actions}</GameActions>
          </>
        }
      >
        <div
          class={styles['setupSplit']}
          data-setup-split="true"
          data-details-across={String(props.detailsAcross === true)}
        >
          <div class={styles['setupMain']}>
            {props.children}
            <GameActions>{props.actions}</GameActions>
          </div>
          <div class={styles['setupAside']}>{aside.content()}</div>
        </div>
      </Show>
    </GameSection>
  );
}
