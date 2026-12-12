import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { type Accessor, createEffect, createSignal, Show } from 'solid-js';
import { ChevronDownIcon, ChevronUpIcon } from '../icons';
import { ELEMENT_LAYOUT_EVENT } from '../measure';
import { observeElementResize } from '../observe-element-resize';
import { useUiCue } from '../theme-context/index';
import { TypingDots } from '../typing-dots/index';

const BUBBLE_LINE_HEIGHT = 24;
const DEFAULT_NUMBER_OF_LINES = 2;
const PAPER = { background: 'var(--ui-color-surface)' };
const INK = 'var(--ui-color-text)';

export type SpeechBubbleProps = {
  text: string;
  /** Optional strip rendered above the message body. Use null to reserve the strip and center the words. */
  header?: JSX.Element | undefined;
  /**
   * Minimum number of lines reserved in the bubble. Longer text expands it.
   * Defaults to `2`.
   */
  numberOfLines?: number | undefined;
  /**
   * The bubble never grows past `numberOfLines`, so what sits under it (a
   * board) never moves when the words change. Longer words are cut short
   * on screen. The expand control shows the full text over the board.
   * A second press or a new message collapses it.
   */
  fixedHeight?: boolean | undefined;
  /** When `true` and no text is available, renders the typing dots. Defaults to `false`. */
  loading?: boolean | undefined;
};

function createWordsCut(args: {
  readonly words: Accessor<HTMLElement | undefined>;
  readonly text: Accessor<string>;
  readonly room: Accessor<number | null>;
}): Accessor<boolean> {
  const [cut, setCut] = createSignal(false);
  createEffect(
    () => ({ words: args.words(), text: args.text(), room: args.room() }),
    ({ words, room }) => {
      if (words === undefined || room === null) {
        setCut(false);
        return undefined;
      }
      const read = (): void => {
        setCut(words.scrollHeight > room + 1);
      };
      read();
      words.addEventListener(ELEMENT_LAYOUT_EVENT, read);
      const stop = observeElementResize(words, read);
      return () => {
        words.removeEventListener(ELEMENT_LAYOUT_EVENT, read);
        stop();
      };
    }
  );
  return cut;
}

function WholeMessageToggle(props: {
  readonly cut: boolean;
  readonly open: boolean;
  readonly onToggle: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const cue = useUiCue();
  return (
    <>
      <div class="box size-6 items-center justify-center" aria-hidden="true">
        <Show when={props.cut}>
          <Show
            when={props.open}
            fallback={<ChevronDownIcon size="sm" tone="secondary" />}
          >
            <ChevronUpIcon size="sm" tone="secondary" />
          </Show>
        </Show>
      </div>
      <Show when={props.cut}>
        <SdkButton
          class={
            props.open
              ? 'clickable absolute inset-0 rounded-b-card'
              : 'clickable absolute -inset-x-4 top-0 -bottom-3 rounded-b-card'
          }
          type="button"
          onClick={() => {
            cue(props.open ? 'collapse' : 'expand');
            props.onToggle();
          }}
          aria-expanded={props.open ? 'true' : 'false'}
          aria-label={
            props.open ? t`Show less of the message` : t`Show the whole message`
          }
        />
      </Show>
    </>
  );
}

type SpeechBubbleCut = Parameters<typeof WholeMessageToggle>[0]['cut'];

function SpeechBubbleText(props: {
  text: string;
  loading: boolean;
  lines: number;
  fixed: boolean;
  open: boolean;
  cut: SpeechBubbleCut;
  setWords: (element: HTMLElement) => void;
  onToggle: () => void;
}): JSX.Element {
  return (
    <Show
      when={props.loading && props.text.trim().length === 0}
      fallback={
        <div
          class={
            props.open
              ? 'box absolute -inset-x-3 top-0 z-1 flex-row items-start gap-2 rounded-b-card px-3 pb-3 shadow-float'
              : 'box flex-row items-center gap-2'
          }
          style={props.open ? PAPER : undefined}
        >
          <p
            ref={props.setWords}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            class="text min-w-0 flex-1"
            style={{
              color: INK,
              'line-height': `${BUBBLE_LINE_HEIGHT}px`,
              'overflow-wrap': 'anywhere',
              ...(props.fixed && !props.open
                ? {
                    display: '-webkit-box',
                    '-webkit-box-orient': 'vertical',
                    '-webkit-line-clamp': String(props.lines),
                    overflow: 'hidden',
                  }
                : {}),
            }}
          >
            {props.text}
          </p>
          <Show when={props.fixed}>
            <WholeMessageToggle
              cut={props.cut}
              open={props.open}
              onToggle={props.onToggle}
            />
          </Show>
        </div>
      }
    >
      <TypingDots color="textSecondary" height={BUBBLE_LINE_HEIGHT} />
    </Show>
  );
}

/** What someone says, as a white bubble in both schemes: a light island
 * (`data-theme`), so everything in it takes the light palette.
 *
 * Words stay readable while speech loads. The live region remains mounted
 * as messages change; its minimum height reserves space without truncating
 * words, and words start on its first line, so a message that gains or loses
 * a line never moves the lines already shown. */
export function SpeechBubble(props: SpeechBubbleProps): JSX.Element {
  const lines = () => props.numberOfLines ?? DEFAULT_NUMBER_OF_LINES;
  const room = () => lines() * BUBBLE_LINE_HEIGHT;
  const fixed = () => props.fixedHeight === true;
  const [words, setWords] = createSignal<HTMLElement | undefined>();
  const cut = createWordsCut({
    words,
    text: () => props.text,
    room: () => (fixed() ? room() : null),
  });
  const [opened, setOpened] = createSignal(() => {
    void props.text;
    return false;
  });
  const open = () => fixed() && cut() && opened();

  return (
    <div
      class="box flex-1 flex-row items-center min-w-0"
      data-component="SpeechBubble"
      data-theme="light"
      style={{ filter: 'var(--ui-drop-piece)' }}
    >
      <div
        class="box size-4 -me-2 rotate-45 rounded-sm"
        style={PAPER}
        aria-hidden="true"
      />
      <div class="box flex-1 min-w-0 rounded-card px-3 py-2" style={PAPER}>
        <Show when={props.header != null}>
          <div class="box min-h-9 justify-center">{props.header}</div>
        </Show>
        <div
          class="box shrink-0 justify-start"
          style={{
            'min-height':
              props.header === null
                ? `calc(${room()}px + 2.25rem)`
                : `${room()}px`,
          }}
        >
          <SpeechBubbleText
            text={props.text}
            loading={props.loading === true}
            lines={lines()}
            fixed={fixed()}
            open={open()}
            cut={cut()}
            setWords={(element) => setWords(element)}
            onToggle={() => setOpened((now) => !now)}
          />
        </div>
      </div>
    </div>
  );
}
