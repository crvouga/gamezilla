import type { FloatingMenuContent } from './floating-menu-content';

const PANEL_VERTICAL_INSET = 16;
const HEADER_BLOCK_HEIGHT = 64;
const HEADER_WITH_AVATAR_BLOCK_HEIGHT = 72;
const ITEM_ROW_HEIGHT = 44;
const DIVIDER_ROW_HEIGHT = 10;

export function estimateFloatingMenuHeight(
  content: FloatingMenuContent
): number {
  let h = PANEL_VERTICAL_INSET;
  if (content.header !== undefined) {
    h +=
      content.header.avatar !== undefined
        ? HEADER_WITH_AVATAR_BLOCK_HEIGHT
        : HEADER_BLOCK_HEIGHT;
  }
  for (const row of content.rows) {
    if (row.type === 'divider') {
      h += DIVIDER_ROW_HEIGHT;
      continue;
    }
    h += ITEM_ROW_HEIGHT;
  }
  return h;
}
