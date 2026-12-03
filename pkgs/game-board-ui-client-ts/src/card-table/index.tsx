import { Button } from '@pkgs/ui-root-client-ts/button';
import { moveFocus } from '@pkgs/ui-root-client-ts/move-focus';
import {
  emitCue,
  type UiCueChoice,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  untrack,
} from 'solid-js';
import styles from './card-table.module.css';
import componentStyles from './card-table-details.module.css';
import { CardTableContext } from './table-context';

export type CardSuit = 'clubs' | 'diamonds' | 'spades' | 'hearts';
export type CardTablePosition = 'bottom' | 'left' | 'top' | 'right';

export type CardTableCard = {
  readonly id: string;
  readonly rank: string;
  readonly suit: CardSuit;
  readonly suitName: string;
  readonly label: string;
};

export type CardTableSeat = {
  readonly position: CardTablePosition;
  readonly name: string;
  readonly facts: readonly string[];
  readonly active: boolean;
  readonly played: CardTableCard | null;
  readonly won?: string | undefined;
  readonly testId: string;
  readonly player?: JSX.Element | undefined;
  readonly status?: string | undefined;
};

export type CardTableHandCard = CardTableCard & {
  readonly points?: { mark: string; label: string } | undefined;
  readonly enabled: boolean;
  readonly selected: boolean | null;
  readonly refusal?: string | undefined;
};

export type CardTableAction = {
  readonly label: string;
  readonly status?: string | undefined;
  readonly enabled: boolean;
  readonly pending?: boolean | undefined;
  readonly testId: string;
  readonly onActivate: () => void;
};

export type CardTableProps = {
  readonly label: string;
  readonly hearts?: {
    zoom: string;
    fit: string;
    input: {
      view: () => { x: number; y: number; scale: number };
      bind: (element: HTMLElement) => void;
      toggle: () => void;
    };
  };
  /** Disclosure label for the player table while passing on short phones. */
  readonly tableSummary?: string | undefined;
  readonly testId: string;
  readonly seats: readonly CardTableSeat[];
  /** What the table is doing now, in words. */
  readonly center: string;
  /**
   * The host already shows `center` beside the table (a game's turn line):
   * the table keeps saying it to a listener but draws it only once.
   */
  readonly centerSpokenOnly?: boolean | undefined;
  /**
   * Tricks are being played: the trick in the middle of the table shows
   * an empty place for each seat yet to play. While cards are chosen or
   * passed nothing is played, and the middle of the table stays quiet.
   */
  readonly trick?: boolean | undefined;
  readonly hand: readonly CardTableHandCard[];
  readonly handLabel: string;
  /** Visible guidance immediately above the hand. */
  readonly handInstruction?: string | undefined;
  /**
   * While the hand cannot be played because it is not the person's turn:
   * why, said once above the hand. The hand is marked inactive as a whole,
   * not card by card, and pressing a card announces this.
   */
  readonly handWaiting?: string | undefined;
  readonly cardTestId: (id: string) => string;
  readonly onCard: (id: string) => void;
  readonly action?: CardTableAction | undefined;
  /**
   * While cards are chosen to pass: the middle of the table shows where
   * they go (`Passing left`) and a place for each, filled as they are chosen.
   */
  readonly pass?: CardTablePass | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

export type CardTablePass = {
  readonly label: string;
  readonly size: number;
  readonly cards: readonly CardTableCard[];
};

const SYMBOLS: Readonly<Record<CardSuit, string>> = {
  clubs: '♣',
  diamonds: '♦',
  spades: '♠',
  hearts: '♥',
};

function spokenName(card: CardTableCard): string {
  return `${card.rank} ${card.suitName}, ${card.label}`;
}

function CardFace(props: { card: CardTableCard }): JSX.Element {
  return (
    <>
      <span class={styles['index']}>{props.card.rank}</span>{' '}
      <span aria-hidden="true" class={styles['suit']}>
        {SYMBOLS[props.card.suit]}
      </span>{' '}
      <span class={styles['spoken']}>{props.card.suitName}</span>
    </>
  );
}

function Seat(props: { seat: () => CardTableSeat; trick: boolean }) {
  const seat = () => props.seat();
  return (
    <section
      class={[styles['seat'], componentStyles['seat']]}
      data-winner={String(seat().won !== undefined)}
      data-trick={String(props.trick)}
      data-player={String(seat().player !== undefined)}
      data-position={seat().position}
      data-active={String(seat().active)}
      data-testid={seat().testId}
      aria-label={seat().name}
      aria-current={seat().active ? 'step' : undefined}
    >
      <Show
        when={seat().player}
        fallback={<span class={styles['name']}>{seat().name}</span>}
      >
        {seat().player}
      </Show>
      <span class={[styles['facts'], componentStyles['facts']]}>
        <For keyed={false} each={seat().facts}>
          {(fact) => (
            <span class={[styles['fact'], componentStyles['fact']]}>
              {fact()}
            </span>
          )}
        </For>
        <Show when={seat().status}>
          {(status) => (
            <span
              class={
                seat().player === undefined ? styles['fact'] : styles['spoken']
              }
            >
              {status()}
            </span>
          )}
        </Show>
      </span>
    </section>
  );
}

function Trick(props: {
  seats: readonly CardTableSeat[];
  trick: boolean;
}): JSX.Element {
  return (
    <div
      class={[styles['trick'], componentStyles['trick']]}
      data-trick={String(props.trick)}
    >
      <For keyed={false} each={props.seats}>
        {(seat) => (
          <span
            class={styles['slot']}
            role="group"
            aria-label={seat().name}
            data-position={seat().position}
            data-filled={String(seat().played !== null)}
            data-won={String(seat().won !== undefined)}
          >
            <Show when={seat().played}>
              {(card) => (
                <span
                  class={styles['card']}
                  data-suit={card().suit}
                  role="img"
                  aria-label={[spokenName(card()), seat().won]
                    .filter(Boolean)
                    .join(', ')}
                  data-testid={`${seat().testId}-played`}
                  data-card={card().id}
                >
                  <CardFace card={card()} />
                </span>
              )}
            </Show>
            <Show when={seat().played && seat().won}>
              {(won) => (
                <span class={componentStyles['won']} aria-hidden="true">
                  {won()}
                </span>
              )}
            </Show>
          </span>
        )}
      </For>
    </div>
  );
}

const MOVES: Readonly<Record<string, (at: number, last: number) => number>> = {
  ArrowRight: (at, last) => Math.min(last, at + 1),
  ArrowDown: (at, last) => Math.min(last, at + 1),
  ArrowLeft: (at) => Math.max(0, at - 1),
  ArrowUp: (at) => Math.max(0, at - 1),
  Home: () => 0,
  End: (_at, last) => last,
};

const ONE_ROW_MAX = 7;

export function handSplit(suits: readonly string[]): number {
  const count = suits.length;
  if (count <= ONE_ROW_MAX) return count;
  const middle = Math.ceil(count / 2);
  const fits = (top: number): boolean =>
    top <= ONE_ROW_MAX && count - top <= ONE_ROW_MAX;
  const boundaries = suits
    .map((_, at) => at)
    .filter((at) => at > 0 && suits[at] !== suits[at - 1] && fits(at))
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || b - a);
  return boundaries[0] ?? middle;
}

export function handPlace(
  index: number,
  suits: readonly string[]
): { readonly row: 0 | 1; readonly step: number } {
  const top = handSplit(suits);
  const bottom = suits.length - top;
  const wide = Math.max(top, bottom);
  if (index < top) return { row: 0, step: (wide - top) / 2 + index };
  const along = top === bottom ? 0.5 : (wide - bottom) / 2;
  return { row: 1, step: along + index - top };
}

export function handSpan(suits: readonly string[]): number {
  return Math.max(1, ...suits.map((_, at) => handPlace(at, suits).step));
}

function handCardStyle(
  index: number,
  suits: readonly string[]
): JSX.CSSProperties {
  const place = handPlace(index, suits);
  return {
    '--hand-row': String(place.row),
    '--hand-step': String(place.step),
  };
}

function HandCardFace(props: { card: CardTableHandCard }): JSX.Element {
  return (
    <>
      <CardFace card={props.card} />
      <Show when={props.card.points?.mark}>
        {(mark) => (
          <span data-hearts-points="" aria-hidden="true">
            {mark()}
          </span>
        )}
      </Show>
    </>
  );
}

function createHandFocus(
  ids: () => readonly string[],
  row: () => HTMLDivElement | undefined
) {
  const [current, setCurrent] = createSignal(0);
  const buttons = () =>
    row()?.querySelectorAll<HTMLButtonElement>('button') ?? [];
  const focusAt = (at: number): void => {
    const next = Math.max(0, Math.min(at, ids().length - 1));
    setCurrent(next);
    buttons()[next]?.focus();
  };
  let played = false;
  createEffect(
    () => ({ last: ids().length - 1, was: untrack(current) }),
    ({ last, was }) => {
      const at = Math.min(was, Math.max(0, last));
      setCurrent(at);
      const active = row()?.ownerDocument.activeElement;
      const lost =
        active === null ||
        active === undefined ||
        active === row()?.ownerDocument.body;
      if (played && lost) moveFocus(buttons()[at]);
      played = false;
    },
    { defer: true }
  );
  const move = (event: KeyboardEvent, at: number): void => {
    const step = MOVES[event.key];
    if (step === undefined) return;
    event.preventDefault();
    focusAt(step(at, ids().length - 1));
  };
  return {
    current,
    setCurrent,
    move,
    markPlayed: () => {
      played = true;
    },
  };
}

function selectionCue(card: CardTableHandCard): UiCueChoice {
  if (card.selected === null) return 'none';
  return card.selected ? 'cancel' : 'choose';
}

function Hand(
  props: CardTableProps & {
    readonly onRefused: (reason: string) => void;
    readonly reasonId: (reason: string) => string | undefined;
  }
): JSX.Element {
  const cue = useUiCue();
  let row: HTMLDivElement | undefined;
  const ids = createMemo(() => props.hand.map((card) => card.id));
  const suits = createMemo(() => props.hand.map((card) => card.suit));
  const byId = createMemo(
    () => new Map(props.hand.map((card) => [card.id, card] as const))
  );
  const focus = createHandFocus(ids, () => row);
  return (
    <div
      ref={row}
      class={styles['hand']}
      style={{
        '--hand-span': String(handSpan(suits())),
      }}
      role="toolbar"
      aria-label={props.handLabel}
      data-crowded={String(props.hand.length > ONE_ROW_MAX)}
      data-waiting={String(props.handWaiting !== undefined)}
      data-testid={`${props.testId}-hand`}
    >
      <For each={ids()}>
        {(id, index) => (
          <Show when={byId().get(id)}>
            {(card) => (
              <>
                <SdkButton
                  type="button"
                  class={styles['card']}
                  style={handCardStyle(index(), suits())}
                  data-refused={String(card().refusal !== undefined)}
                  data-suit={card().suit}
                  data-testid={props.cardTestId(id)}
                  data-card={id}
                  aria-label={[spokenName(card()), card().points?.label]
                    .filter(Boolean)
                    .join(', ')}
                  aria-pressed={ariaBoolean(card().selected ?? undefined)}
                  aria-disabled={ariaBoolean(!card().enabled)}
                  aria-describedby={props.reasonId(
                    card().refusal ?? props.handWaiting ?? ''
                  )}
                  title={card().refusal ?? props.handWaiting}
                  tabindex={index() === focus.current() ? 0 : -1}
                  onFocus={() => focus.setCurrent(index())}
                  onKeyDown={(event) => focus.move(event, index())}
                  onClick={() => {
                    if (card().enabled) {
                      emitCue(cue, selectionCue(card()));
                      focus.markPlayed();
                      props.onCard(id);
                    } else {
                      const reason = card().refusal ?? props.handWaiting;
                      if (reason === undefined) return;
                      cue('warning');
                      props.onRefused(reason);
                    }
                  }}
                >
                  <HandCardFace card={card()} />
                </SdkButton>
              </>
            )}
          </Show>
        )}
      </For>
    </div>
  );
}

function PassArea(props: { pass: CardTablePass }): JSX.Element {
  const places = createMemo((): readonly (CardTableCard | null)[] => {
    const cards = props.pass.cards;
    return Array.from(
      { length: props.pass.size },
      (_, at) => cards[at] ?? null
    );
  });
  return (
    <div class={[styles['pass'], componentStyles['pass']]} aria-hidden="true">
      <span class={[styles['passLabel'], componentStyles['passLabel']]}>
        {props.pass.label}
      </span>
      <span class={styles['passPlaces']} data-pass-tray="">
        <For keyed={false} each={places()}>
          {(card) => (
            <span class={styles['slot']} data-filled={String(card() !== null)}>
              <Show when={card()}>
                {(shown) => (
                  <span class={styles['card']} data-suit={shown().suit}>
                    <CardFace card={shown()} />
                  </span>
                )}
              </Show>
            </span>
          )}
        </For>
      </span>
    </div>
  );
}

function ActionRow(props: { action: CardTableAction }): JSX.Element {
  const pending = (): boolean => props.action.pending === true;
  return (
    <div class={styles['action']}>
      <p class={styles['actionStatus']} aria-live="polite">
        {props.action.status}
      </p>
      <Button
        title={props.action.label}
        variant={
          pending() ? 'ghost' : props.action.enabled ? 'solid' : 'outline'
        }
        intent={pending() ? 'neutral' : undefined}
        disabled={!props.action.enabled}
        loading={pending()}
        loadingLabel={props.action.label}
        onClick={() => {
          if (!pending()) props.action.onActivate();
        }}
        dataSet={{ testid: props.action.testId }}
      />
    </div>
  );
}

function HandGuidance(
  props: CardTableProps & {
    readonly reasons: readonly string[];
    readonly refusal: string;
  }
): JSX.Element {
  return (
    <>
      <Show
        when={
          props.handInstruction &&
          props.handWaiting === undefined &&
          !props.hand.some((card) => card.refusal !== undefined)
        }
      >
        <p class={styles['guidance']}>{props.handInstruction}</p>
      </Show>
      <Show when={props.handWaiting}>
        {(waiting) => (
          <p
            id={`${props.testId}-waiting`}
            class={styles['guidance']}
            data-emphasis={String(waiting() === props.refusal)}
          >
            {waiting()}
          </p>
        )}
      </Show>
      <For each={props.reasons}>
        {(reason, index) => (
          <p
            class={styles['guidance']}
            data-emphasis={String(reason === props.refusal)}
          >
            <span id={`${props.testId}-reason-${index()}`}>{reason}</span>
          </p>
        )}
      </For>
    </>
  );
}

function HandTray(props: CardTableProps): JSX.Element {
  const [refusal, setRefusal] = createSignal(() => {
    void props.center;
    return '';
  });
  const reasons = createMemo(() => [
    ...new Set(
      props.hand.flatMap((card) => (card.refusal ? [card.refusal] : []))
    ),
  ]);
  const reasonId = (reason: string): string | undefined => {
    if (reason !== '' && reason === props.handWaiting)
      return `${props.testId}-waiting`;
    const index = reasons().indexOf(reason);
    return index < 0 ? undefined : `${props.testId}-reason-${index}`;
  };
  return (
    <div class={componentStyles['tray']}>
      <Show when={props.hand.length > 0}>
        <Hand {...props} onRefused={setRefusal} reasonId={reasonId} />
      </Show>
      <p
        class={styles['refusal']}
        role="status"
        data-spoken-only={String(
          reasons().includes(refusal()) || refusal() === props.handWaiting
        )}
        data-testid={`${props.testId}-refusal`}
      >
        {refusal()}
      </p>
      <Show when={props.action}>
        {(action) => <ActionRow action={action()} />}
      </Show>
      <div class={componentStyles['guide']}>
        <HandGuidance {...props} reasons={reasons()} refusal={refusal()} />
      </div>
    </div>
  );
}

/**
 * `CardTable` -- four seats around a card game's shared play, and the
 * viewer's own hand.
 *
 * Each seat is a plate at its edge of the felt: the person sitting there
 * when the host lends them (`player`, a `GameTableSeat`), else the seat's
 * name, then its facts on one quiet line (cards held, score), and whether it
 * is deciding now (`aria-current`; while tricks are played also a strong
 * accent ring, while cards are passed every seat chooses at once and the
 * ring stays off). The middle of the table holds the trick: every seat's
 * card on its own side, an empty place for a seat yet to play; while cards
 * are passed it shows where they go and a place for each card chosen
 * (`pass`). The centre says what the table is doing; a host that already
 * shows that line beside the table keeps it for listeners only
 * (`centerSpokenOnly`). Cards are drawn as cards: the rank and a small pip
 * in the corner and a large pip in the middle, at full contrast; only a card
 * the rules refuse is dimmed. The hand is a row of card buttons side by
 * side, never overlapping, so every face reads whole (more than seven cards
 * lie in two rows, or wrap into rows of five in narrow containers); a chosen card lifts 8px out of its row with a strong ring. Arrow keys, Home and End move between them, Enter or Space plays or
 * selects a card, and a card the rules do not allow says why instead of
 * acting. Focus stays in the hand when a played card leaves it. Suits are
 * written as symbols and named in each card's words, never told by colour
 * alone. An optional action confirms a selection (passing cards), with how
 * far the selection is beside it, and shows when it is sent.
 *
 * The table is a compass at every width: North across the top, West and
 * East beside the trick, the viewer across the bottom. On a phone North and
 * South are strips the felt's width, and every row is as tall as what it
 * holds, so no seat lies over another or over the trick. The felt and the
 * tray under it (hand, action, guidance) keep one height in every phase,
 * hand or none, so nothing on the board moves as the game goes on.
 *
 * @example
 * ```tsx
 * <CardTable label="Table" testId="t" seats={seats} center="Your lead"
 *   hand={hand} handLabel="Your hand" cardTestId={(id) => `t-card-${id}`}
 *   onCard={play} />
 * ```
 */
export function CardTable(props: CardTableProps): JSX.Element {
  const seatIds = createMemo(() => props.seats.map((seat) => seat.testId));
  const seatsById = createMemo(
    () => new Map(props.seats.map((seat) => [seat.testId, seat]))
  );
  return (
    <div
      class={styles['root']}
      data-hearts-table={props.hearts ? '' : undefined}
      ref={(element) => {
        props.hearts?.input.bind(element);
      }}
      data-testid={props.testId}
      {...dataAttrs({ component: 'CardTable', ...props.dataSet })}
    >
      <CardTableContext
        passing={props.pass !== undefined && props.trick !== true}
        summary={props.tableSummary}
        testId={props.testId}
      >
        <div
          data-hearts-viewport={props.hearts ? '' : undefined}
          style={
            props.hearts && {
              '--hearts-pan-x': `${props.hearts.input.view().x * 100}%`,
              '--hearts-pan-y': `${props.hearts.input.view().y * 100}%`,
              '--hearts-scale': String(props.hearts.input.view().scale),
            }
          }
        >
          <div
            class={[
              styles['table'],
              componentStyles['table'],
              { [componentStyles['felt'] ?? '']: true },
            ]}
            data-table-felt=""
            role="group"
            aria-label={props.label}
          >
            <For each={seatIds()}>
              {(id) => (
                <Seat
                  seat={() => {
                    const seat = seatsById().get(id);
                    if (!seat) throw new Error('A rendered seat must exist');
                    return seat;
                  }}
                  trick={props.trick === true}
                />
              )}
            </For>
            <Show when={props.seats.length > 0}>
              <Trick seats={props.seats} trick={props.trick === true} />
            </Show>
            <Show when={props.trick !== true && props.pass}>
              {(pass) => <PassArea pass={pass()} />}
            </Show>
            <p
              class={[styles['center'], componentStyles['center']]}
              data-spoken-only={String(props.centerSpokenOnly === true)}
              aria-live="polite"
              data-testid={`${props.testId}-center`}
            >
              {props.center}
            </p>
          </div>
        </div>
      </CardTableContext>
      <HandTray {...props} />
      <Show when={props.hearts}>
        {(labels) => (
          <div data-hearts-navigation="">
            <Button
              size="sm"
              variant="ghost"
              title={
                labels().input.view().scale > 1 ? labels().fit : labels().zoom
              }
              onClick={labels().input.toggle}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
