export type DriverKey =
  | 'enter'
  | 'backspace'
  | 'tab'
  | 'escape'
  | 'arrowUp'
  | 'arrowDown'
  | 'arrowLeft'
  | 'arrowRight'
  | 'home'
  | 'end'
  | 'space'
  | 'delete'
  | 'commandPalette'
  | 'letterW'
  | 'letterA'
  | 'letterS'
  | 'letterC'
  | 'letterZ'
  | 'letterD';

export type KeyPhase = 'keydown' | 'keyup';

export const DRIVER_KEY_TO_DOM: Record<DriverKey, string> = {
  enter: 'Enter',
  backspace: 'Backspace',
  tab: 'Tab',
  escape: 'Escape',
  arrowUp: 'ArrowUp',
  arrowDown: 'ArrowDown',
  arrowLeft: 'ArrowLeft',
  arrowRight: 'ArrowRight',
  home: 'Home',
  end: 'End',
  space: ' ',
  delete: 'Delete',
  commandPalette: 'Control+k',
  letterW: 'w',
  letterA: 'a',
  letterS: 's',
  letterD: 'd',
  letterC: 'c',
  letterZ: 'z',
};
