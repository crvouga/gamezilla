import { describe, expect, test } from 'bun:test';
import { compositionViolations } from './design-composition';
import {
  materialViolations,
  parseCssRules,
  scriptedPaintViolations,
  svgPaintViolations,
} from './design-materials';
import { designVocabularyViolations } from './design-vocabulary';

function system(css: string): readonly string[] {
  return materialViolations('src/part.module.css', css, 'design-system');
}

describe('parseCssRules', () => {
  test('reads declarations inside nested media and layer blocks', () => {
    const rules = parseCssRules(`
      @layer components {
        @media (hover: hover) {
          .key:hover { box-shadow: var(--ui-elev-button); color: red }
        }
        .well { background: var(--ui-finish-slot) var(--ui-color-surface-muted); }
      }
    `);
    expect(rules.map((rule) => rule.selector)).toEqual(['.key:hover', '.well']);
    expect(rules[0]?.declarations.map((d) => d.property)).toEqual([
      'box-shadow',
      'color',
    ]);
  });

  test('ignores comments and keeps line numbers', () => {
    const [rule] = parseCssRules('/* a { b: c } */\n\n.x {\n  color: red;\n}');
    expect(rule?.declarations[0]).toEqual({
      property: 'color',
      value: 'red',
      line: 4,
    });
  });
});

describe('surface pairing', () => {
  test('a key finish with a key elevation is a physical surface', () => {
    expect(
      system(
        '.k { background: var(--ui-finish-raised) var(--ui-color-surface-elevated); box-shadow: var(--ui-elev-button); }'
      )
    ).toEqual([]);
  });

  test('a panel finish on a key elevation is two surfaces at once', () => {
    const found = system(
      '.k { background-image: var(--ui-finish-surface); box-shadow: var(--ui-elev-button); }'
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('finish "surface" with elevation "button"');
  });

  test('a socket takes a raised rim beside its inset', () => {
    expect(
      system(
        '.b { background: var(--ui-finish-slot) var(--ui-color-background); box-shadow: var(--ui-elev-inset), var(--ui-elev-card); }'
      )
    ).toEqual([]);
  });

  test('a board material pairs with any elevation', () => {
    expect(
      system(
        '.b { background: var(--ui-finish-hearts-felt); box-shadow: var(--ui-elev-card); }'
      )
    ).toEqual([]);
  });
});

describe('flat plates', () => {
  test('a rounded surface fill without finish or elevation is rejected', () => {
    const found = system(
      '.field { border-radius: var(--ui-radius-control); background: var(--ui-color-surface); }'
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('flat plate ".field"');
  });

  test('a molded, circular, square or tinted fill passes', () => {
    expect(
      system(`
        .a { border-radius: var(--ui-radius-card); background: var(--ui-color-surface); box-shadow: var(--ui-elev-card); }
        .b { border-radius: var(--ui-radius-card); background: var(--ui-finish-surface) var(--ui-color-surface); }
        .c { border-radius: 50%; background: var(--ui-color-surface); }
        .d { background: var(--ui-color-surface); }
        .e { border-radius: var(--ui-radius-sm); background: var(--ui-color-tint-subtle); }
      `)
    ).toEqual([]);
  });

  test('only the design system holds its plates to the model', () => {
    expect(
      materialViolations(
        'src/board.css',
        '.a { border-radius: var(--ui-radius-sm); background: var(--ui-color-surface); }',
        'component'
      )
    ).toEqual([]);
  });
});

describe('rings and scripted paint', () => {
  const path = 'src/part.module.css';

  test('a ring takes a width token, not a length', () => {
    expect(
      designVocabularyViolations(
        [
          {
            path,
            text: '.a { box-shadow: 0 0 0 3px var(--ui-color-tint); } .b { box-shadow: inset 0 0 0 var(--ui-space-xs) currentColor; }',
          },
        ],
        'design-system'
      )
    ).toHaveLength(2);
    expect(
      designVocabularyViolations(
        [
          {
            path,
            text: '.a { box-shadow: 0 0 0 var(--ui-ring-focus) var(--ui-color-tint), var(--ui-elev-button); }',
          },
        ],
        'design-system'
      )
    ).toEqual([]);
  });

  test('text shadows and backdrop blur are outside the physical model', () => {
    const found = system(
      '.a { text-shadow: 0 1px black; backdrop-filter: blur(4px); }'
    );
    expect(found).toHaveLength(2);
  });

  test('scripted surface paint must be a token read', () => {
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const s = { 'box-shadow': `inset 0 0 0 4px ${color}` };"
      )
    ).toHaveLength(1);
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const s = { boxShadow: '0 1px 2px #000' };"
      )
    ).toHaveLength(1);
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const s = { 'box-shadow': `var(${name})`, 'background-color': color };"
      )
    ).toEqual([]);
  });
});

describe('interaction feedback', () => {
  test('a surface moves under a pointer only through the theme motion tokens', () => {
    expect(system('.k:hover { transform: translateY(-1px); }')).toHaveLength(1);
    expect(system('.k:active { transform: var(--ui-motion-press); }')).toEqual(
      []
    );
    expect(system('.k { transform: translateY(-50%); }')).toEqual([]);
  });
});

describe('drawn paint', () => {
  test('a drawing takes its gradients from SvgFinish', () => {
    expect(
      svgPaintViolations(
        'src/art.tsx',
        '<linearGradient id="a"><stop offset="0" /></linearGradient>'
      )
    ).toHaveLength(1);
    expect(
      svgPaintViolations(
        'src/create-icon/index.tsx',
        '<linearGradient id="a" />'
      )
    ).toEqual([]);
  });

  test('geometry may be dynamic but never a static literal', () => {
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const s = { 'border-radius': '9999px' };"
      )
    ).toHaveLength(1);
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const s = { 'font-size': `${size * 0.4}px` };"
      )
    ).toEqual([]);
    expect(
      scriptedPaintViolations(
        'src/a.tsx',
        "const v = ready ? 'outline' : 'solid';"
      )
    ).toEqual([]);
  });
});

describe('composition: what a screen may say about appearance', () => {
  const hits = (code: string) =>
    compositionViolations({ path: 'src/screen.tsx', text: code });

  test('radius and border are refused on any component', () => {
    expect(hits('const a = <Pressable radius="card" />;')).toHaveLength(1);
    expect(hits('const a = <Surface border />;')).toHaveLength(1);
  });

  test('a fill tone is refused on Surface but a text tone is not', () => {
    expect(hits('const a = <Surface tone="muted" />;')).toHaveLength(1);
    expect(hits('const a = <P tone="secondary" />;')).toEqual([]);
  });

  test('a fill tone is refused on every region component, a kind is not', () => {
    for (const name of ['Toolbar', 'Pane', 'ScrollView', 'VirtualList']) {
      expect(hits(`const a = <${name} tone="surface" />;`)).toHaveLength(1);
      expect(hits(`const a = <${name} kind="panel" />;`)).toEqual([]);
    }
    expect(hits('const a = <Notice tone="error" />;')).toEqual([]);
  });

  test('an icon is sized by a step and inked by a tone, never by pixels or a color', () => {
    expect(hits('const a = <SearchIcon color="icon" />;')).toHaveLength(1);
    expect(hits('const a = <row.Icon strokeWidth={3} />;')).toHaveLength(1);
    expect(hits('const a = <PuzzleArt color="x" />;')).toHaveLength(1);
    expect(
      hits('const a = <SearchIcon size="sm" tone="secondary" bold />;')
    ).toEqual([]);
    expect(
      hits("import { iconPixels } from '@pkgs/ui-root-client-ts/create-icon';")
    ).toHaveLength(1);
    expect(hits('const a = <Notice color="x" />;')).toEqual([]);
  });

  test('a pixel dimension is refused on any component, a named step is not', () => {
    expect(hits('const a = <Avatar size={40} />;')).toHaveLength(1);
    expect(hits('const a = <Skeleton height={28} />;')).toHaveLength(1);
    expect(hits('const a = <IconButton size={44} />;')).toHaveLength(1);
    expect(hits('const a = <Avatar size="md" />;')).toEqual([]);
    expect(hits('const a = <Skeleton height="title" width="60%" />;')).toEqual(
      []
    );
    expect(
      hits("import { avatarPixels } from '@pkgs/ui-root-client-ts/avatar';")
    ).toHaveLength(1);
  });

  test('what it is, not what it looks like, passes', () => {
    expect(
      hits(
        'const a = <Surface kind="panel" padding="md"><Pressable shape="card" /></Surface>;'
      )
    ).toEqual([]);
  });
});
