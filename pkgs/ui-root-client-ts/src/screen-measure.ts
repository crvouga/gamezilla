export type ScreenMeasure = 'menu' | 'prose' | 'list' | 'full';

export const SCREEN_MAX_WIDTH: Readonly<Record<ScreenMeasure, string>> = {
  menu: '720px',
  prose: '720px',
  full: '100%',
  list: '720px',
};
