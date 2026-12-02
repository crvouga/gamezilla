import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { isSoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UI_CUES } from '@pkgs/ui-root-client-ts/theme-context';
import {
  createPolicedCuePort,
  HOT_CUES,
  OUTCOME_QUIET_MS,
  quietMsAfter,
  TICK_QUIET_MS,
  UI_SOUND_THEME,
} from '../src/ui-sound-theme';

function playedThrough(): {
  readonly heard: string[];
  readonly cue: (cue: UiCue) => void;
  readonly advance: (ms: number) => void;
} {
  const { clock } = createHarnessClock();
  const heard: string[] = [];
  const cue = createPolicedCuePort((sound) => heard.push(sound), clock);
  return { heard, cue, advance: (ms) => clock.advance(ms) };
}

const ASSET_URLS: Readonly<Record<string, string>> = soundAssetUrls;

describe('the sound theme', () => {
  test('every cue of the design system has a sound that exists', () => {
    expect(Object.keys(UI_SOUND_THEME).sort()).toEqual([...UI_CUES].sort());
    for (const cue of UI_CUES) {
      const sound = UI_SOUND_THEME[cue];
      expect(isSoundId(sound)).toBe(true);
      expect(ASSET_URLS[sound]).toBeString();
    }
  });

  test('the hottest cues are real cues', () => {
    for (const cue of HOT_CUES) expect(UI_CUES).toContain(cue);
  });

  test('press cues are told apart by weight', () => {
    const sounds = new Set([
      UI_SOUND_THEME.press,
      UI_SOUND_THEME['press-primary'],
      UI_SOUND_THEME['press-secondary'],
      UI_SOUND_THEME['press-destructive'],
    ]);
    expect(sounds.size).toBe(4);
  });
});

describe('the moments around the person', () => {
  const MOMENTS = [
    'notification',
    'connection-lost',
    'connection-restored',
    'space-person-joined',
    'space-person-left',
    'friend-online',
    'friend-offline',
  ] as const satisfies readonly UiCue[];

  test('each has a sound of its own, told apart from the person own outcomes', () => {
    const sounds = new Set(MOMENTS.map((cue) => UI_SOUND_THEME[cue]));
    expect(sounds.size).toBe(MOMENTS.length);
    for (const own of ['space-joined', 'space-left', 'success'] as const)
      expect(sounds.has(UI_SOUND_THEME[own])).toBe(false);
  });

  test('plays once per outcome window like every other outcome', () => {
    for (const cue of MOMENTS) expect(quietMsAfter(cue)).toBe(OUTCOME_QUIET_MS);
    expect(quietMsAfter('validation-error')).toBe(OUTCOME_QUIET_MS);
    expect(quietMsAfter('validation-success')).toBe(OUTCOME_QUIET_MS);
  });
});

describe('the cue policy on a virtual clock', () => {
  test('plays the sound the theme gives the cue', () => {
    const { heard, cue } = playedThrough();
    cue('success');
    expect(heard).toEqual([UI_SOUND_THEME.success]);
  });

  test('drops a repeat of the same cue inside its quiet time and plays it after', () => {
    const { heard, cue, advance } = playedThrough();
    cue('press');
    advance(quietMsAfter('press') - 1);
    cue('press');
    expect(heard).toHaveLength(1);
    advance(1);
    cue('press');
    expect(heard).toHaveLength(2);
  });

  test('keeps slider ticks sparser than presses', () => {
    const { heard, cue, advance } = playedThrough();
    cue('tick');
    advance(TICK_QUIET_MS - 1);
    cue('tick');
    expect(heard).toHaveLength(1);
    advance(1);
    cue('tick');
    expect(heard).toHaveLength(2);
    expect(TICK_QUIET_MS).toBeGreaterThan(quietMsAfter('press'));
  });

  test('plays an outcome once however many layers announce it', () => {
    const { heard, cue, advance } = playedThrough();
    cue('error');
    cue('error');
    advance(OUTCOME_QUIET_MS - 1);
    cue('error');
    expect(heard).toHaveLength(1);
    advance(1);
    cue('error');
    expect(heard).toHaveLength(2);
  });

  test('never silences one cue because another just played', () => {
    const { heard, cue } = playedThrough();
    cue('press-primary');
    cue('success');
    cue('tab');
    expect(heard).toEqual([
      UI_SOUND_THEME['press-primary'],
      UI_SOUND_THEME.success,
      UI_SOUND_THEME.tab,
    ]);
  });
});
