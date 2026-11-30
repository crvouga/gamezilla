import { describe, expect, test } from 'bun:test';
import { designVocabularyViolations } from './design-vocabulary';

function board(
  css: string,
  profile: 'component' | 'design-system' = 'component'
) {
  return designVocabularyViolations(
    [{ path: 'src/board.css', text: css }],
    profile
  );
}

describe('stylesheet literals outside the design system', () => {
  test('type, radius, spacing and motion literals are rejected', () => {
    const found = board(`
      .a { font-size: 14px; font-weight: 600; font-family: system-ui, sans-serif; }
      .b { border-radius: 2px; padding: 0 16px; gap: 8px; }
      .c { transition: transform 120ms cubic-bezier(0.2, 0.7, 0.3, 1); }
      .d { animation: settle var(--ui-duration-fast) ease-out; }
      .e { font: 400 15px / 22px var(--ui-font-sans); }
    `);
    expect(found.map((line) => line.split(': ')[1])).toEqual([
      'raw type size "font-size',
      'raw font weight "font-weight',
      'raw font face "font-family',
      'raw radius "border-radius',
      'raw spacing "padding',
      'raw spacing "gap',
      'raw motion "transition',
      'raw motion "animation',
      'raw font shorthand "font',
    ]);
  });

  test('token reads, zero, round corners and unitless leading pass', () => {
    expect(
      board(`
        .a { font-size: var(--ui-font-size-sm); font-weight: var(--ui-font-weight-bold); }
        .b { font-family: var(--ui-font-display); line-height: 1; border-radius: 50%; }
        .c { padding: 0; margin: calc(var(--ui-space-1) / 2); font-size: 0; }
        .d { transition: transform var(--ui-duration-fast) var(--ui-easing-spring); }
        .e { --local-gap: 8px; }
      `)
    ).toEqual([]);
  });

  test('a stepped activity indicator keeps its checked revolution', () => {
    expect(
      board('.spin { animation: activity-step 1000ms steps(8, end) infinite; }')
    ).toEqual([]);
  });

  test('the design system reads its own tokens too', () => {
    expect(board('.a { font-size: 14px; }', 'design-system')).toHaveLength(1);
  });

  test('font files, relative em and zero are not literals', () => {
    expect(
      board(`
        @font-face { font-family: "Google Sans"; font-weight: 500; }
        .a { font-size: max(var(--ui-font-size-base), 1em); margin: 0; }
      `)
    ).toEqual([]);
  });
});
