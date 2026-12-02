import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Show } from 'solid-js';
import styles from '../game-ui.module.css';
import componentStyles from './game-section.module.css';

/**
 * Named game content section with optional description and footer. Compose game controls in its body; the generated heading labels the section for assistive technology.
 */
export type GameSectionProps = {
  title: JSX.Element;
  description?: JSX.Element;
  children: JSX.Element;
  footer?: JSX.Element;
  /**
   * A quiet control at the title's far end: a way out of the section
   * (`History and stats`), kept apart from the commands in its footer.
   */
  trailing?: JSX.Element;
  /**
   * Beside a wide board (`GameLayout`), the section stretches to the foot
   * of its column, so the board and the rail end on one line; a move table
   * in it takes the extra room and scrolls inside. Phones keep its own
   * height.
   */
  fill?: boolean | undefined;
  /**
   * A picture of what the section sets up (a game's board preview), as a
   * card of its own paired with the section: beside it and as tall as it
   * when wide, a compact card above it on a phone. Never inside the section
   * among its body, where it reads as one more item of the body.
   */
  media?: JSX.Element | undefined;
  dataSet?: ComponentDataSet;
};

type ScreenSlot = ReturnType<typeof createScreenSlot>;

function SectionMediaPair(props: {
  media: ScreenSlot;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div class={componentStyles['sectionRoom']} data-section-media="true">
      <div
        class={componentStyles['sectionPair']}
        {...dataAttrs({ component: 'GameSectionPair' })}
      >
        <div
          class={`${componentStyles['sectionMedia']} rounded-card border border-border bg-surface`}
        >
          {props.media.content()}
        </div>
        {props.children}
      </div>
    </div>
  );
}

export function GameSection(props: GameSectionProps): JSX.Element {
  const id = createUniqueId();
  const description = createScreenSlot(() => props.description);
  const footer = createScreenSlot(() => props.footer);
  const trailing = createScreenSlot(() => props.trailing);
  const media = createScreenSlot(() => props.media);
  const card = (): JSX.Element => (
    <section
      class={`${styles['section']} rounded-card border border-border bg-surface`}
      aria-labelledby={id}
      data-fill={String(props.fill === true)}
      data-section-media={String(media.present())}
      {...dataAttrs({ component: 'GameSection', ...props.dataSet })}
    >
      <div class="box gap-1" data-section-part="head">
        <div class="box flex-row items-center justify-between gap-2 min-w-0">
          <h2 id={id} class="text textNavigationTitle min-w-0">
            {props.title}
          </h2>
          <Show when={trailing.present()}>
            <div class="box flex-row items-center shrink-0">
              {trailing.content()}
            </div>
          </Show>
        </div>
        <Show when={description.present()}>
          <p class="text textBody text-text-secondary">
            {description.content()}
          </p>
        </Show>
      </div>
      {props.children}
      <Show when={footer.present()}>
        <div
          class={`${styles['sectionFooter']} ${componentStyles['sectionFoot']}`}
          data-section-part="foot"
        >
          {footer.content()}
        </div>
      </Show>
    </section>
  );
  return (
    <Show when={media.present()} fallback={card()}>
      <SectionMediaPair media={media}>{card()}</SectionMediaPair>
    </Show>
  );
}

/**
 * A row of game commands, wrapping when the line is short. `share`: the
 * commands split the row evenly, each at most a primary command's width
 * (320px), so one prominent command (Start) and its companion (I'm not
 * ready) read as a pair instead of a stretched bar and a stray link.
 * `fill`: the commands split the column's whole width, as a dock's do, so
 * a page's one command lines up with the rows above it.
 */
export function GameActions(props: {
  children: JSX.Element;
  sizing?: 'content' | 'share' | 'fill' | undefined;
}): JSX.Element {
  const content = createScreenSlot(() => props.children);
  return (
    <Show when={content.present()}>
      <div
        class={`${styles['actions']} ${props.sizing === 'fill' ? componentStyles['fill'] : ''}`}
        data-sizing={props.sizing ?? 'content'}
        {...dataAttrs({ component: 'GameActions' })}
      >
        {content.content()}
      </div>
    </Show>
  );
}
