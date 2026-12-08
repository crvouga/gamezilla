import type { DriverKey, KeyPhase } from './keys';

export type ScrollDirection = 'up' | 'down' | 'left' | 'right';

export type WaitState = 'visible' | 'hidden' | 'enabled';

export type WaitTextCondition = {
  readonly text: string | readonly [string, ...string[]];
  readonly exact?: boolean;
};

export type DriverWaitOptions = {
  readonly timeoutMs?: number;
  readonly description?: string;
  readonly visibleOr?: readonly string[];
};

export type AssertionOptions = Pick<
  DriverWaitOptions,
  'timeoutMs' | 'description'
>;

export type UiWaitOptions = { readonly timeoutMs?: number };

export type TapPosition = {
  xRatio: number;
  yRatio: number;
};

export type PointerButton = 'primary' | 'secondary';

export type GestureOptions = {
  readonly button?: PointerButton;
};

export type ElementLayout = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type ActiveFocus = {
  readonly testId: string | null;
  readonly screen: string | null;
  readonly tagName: string;
  readonly role: string | null;
};

export function isWaitTextCondition(
  state: WaitState | WaitTextCondition
): state is WaitTextCondition {
  return typeof state === 'object' && state !== null && 'text' in state;
}

export function waitTextMatches(
  actual: string | null,
  state: WaitTextCondition
): boolean {
  if (actual === null) return false;
  const choices = typeof state.text === 'string' ? [state.text] : state.text;
  return choices.some((expected) =>
    state.exact === false ? actual.includes(expected) : actual === expected
  );
}

export interface Driver {
  readonly kind: string;

  launch(): Promise<void>;

  close(): Promise<void>;

  get(testId: string): DriverNode;

  key(key: DriverKey): Promise<void>;

  snapshotHtml(options?: {
    readonly stylesheetHref?: string;
  }): Promise<string | null>;

  activate?(): Promise<void>;

  activeFocus?(): Promise<ActiveFocus | null>;
}

export type DriverNode = {
  get(testId: string): DriverNode;

  attribute(name: string): Promise<string | null>;

  tap(options?: UiWaitOptions): Promise<void>;

  tapAt(position: TapPosition, options?: GestureOptions): Promise<void>;

  drag(
    from: TapPosition,
    to: TapPosition,
    options?: GestureOptions
  ): Promise<void>;

  layout(): Promise<ElementLayout | null>;

  input(text: string, options?: UiWaitOptions): Promise<void>;

  selectFile(file: {
    readonly name: string;
    readonly bytes: readonly number[];
  }): Promise<void>;

  clear(): Promise<void>;

  key(key: DriverKey, phase?: KeyPhase): Promise<void>;

  scroll(direction: ScrollDirection, amount?: number): Promise<void>;

  wait(
    state: WaitState | WaitTextCondition,
    options?: DriverWaitOptions
  ): Promise<void>;

  readonly expect: {
    visible(options?: AssertionOptions): Promise<void>;
    hidden(options?: AssertionOptions): Promise<void>;
    text(
      expected: string,
      options?: AssertionOptions & { exact?: boolean }
    ): Promise<void>;
  };

  isVisible(): Promise<boolean>;

  text(): Promise<string | null>;
};
