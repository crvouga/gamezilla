import type { SonicLayer } from '@pkgs/sounds-shared-ts/sonic-identity';
import {
  SONIC_LAYERS,
  SONIC_MASTER,
} from '@pkgs/sounds-shared-ts/sonic-identity';
import type { Samples } from './dsp';
import { capDuration, finish, finishLoop, mix, trimTail } from './dsp';
import { air, bar, bell, felt, noteHz, softTone, thock, tick } from './voices';
import { blast, cannon, oceanMusic, sink, sonar, splash } from './voices-naval';

export type VoiceSpec =
  | {
      readonly kind: 'bar';
      readonly note: string;
      readonly decayMs: number;
      readonly durationMs: number;
      readonly brightness: number;
    }
  | {
      readonly kind: 'bell';
      readonly note: string;
      readonly decayMs: number;
      readonly durationMs: number;
      readonly brightness: number;
    }
  | {
      readonly kind: 'soft';
      readonly note: string;
      readonly decayMs: number;
      readonly durationMs: number;
      readonly brightness: number;
    }
  | {
      readonly kind: 'thock';
      readonly bodyHz: number;
      readonly durationMs: number;
    }
  | { readonly kind: 'tick'; readonly brightnessHz: number }
  | {
      readonly kind: 'felt';
      readonly thumpHz: number;
      readonly durationMs: number;
      readonly softness: number;
    }
  | {
      readonly kind: 'air';
      readonly centerHz: number;
      readonly durationMs: number;
      readonly peakAtMs: number;
    }
  | { readonly kind: 'cannon' }
  | { readonly kind: 'splash' }
  | { readonly kind: 'blast' }
  | { readonly kind: 'sink' }
  | {
      readonly kind: 'sonar';
      readonly note: string;
      readonly durationMs: number;
    }
  | {
      readonly kind: 'oceanMusic';
      readonly durationMs: number;
    };

export type Part = {
  readonly atMs: number;
  readonly voice: VoiceSpec;
  readonly gain: number;
};

export type Recipe = {
  readonly id: string;
  readonly layer: SonicLayer;
  readonly tags: readonly string[];
  readonly usage: string;
  readonly parts: readonly Part[];
};

export type RecipeVariant = {
  readonly detuneCents: number;
  readonly seedOffset: number;
};

function renderTonalVoice(
  voice: Extract<
    VoiceSpec,
    { readonly kind: 'bar' | 'bell' | 'soft' | 'sonar' }
  >,
  seed: number,
  detune: number
): Samples {
  if (voice.kind === 'sonar') {
    return sonar(noteHz(voice.note) * detune, voice.durationMs);
  }
  const args = {
    frequencyHz: noteHz(voice.note) * detune,
    durationMs: voice.durationMs,
    decayMs: voice.decayMs,
    brightness: voice.brightness,
  };
  if (voice.kind === 'bar') return bar(args, seed);
  if (voice.kind === 'bell') return bell(args);
  return softTone(args);
}

function renderMechanicalVoice(
  voice: Extract<
    VoiceSpec,
    { readonly kind: 'thock' | 'tick' | 'felt' | 'air' }
  >,
  seed: number,
  detune: number
): Samples {
  if (voice.kind === 'thock') {
    return thock({
      bodyHz: voice.bodyHz * detune,
      durationMs: voice.durationMs,
      seed,
    });
  }
  if (voice.kind === 'tick') return tick(seed, voice.brightnessHz * detune);
  if (voice.kind === 'felt') {
    return felt({
      thumpHz: voice.thumpHz * detune,
      durationMs: voice.durationMs,
      softness: voice.softness,
      seed,
    });
  }
  return air({
    centerHz: voice.centerHz * detune,
    durationMs: voice.durationMs,
    peakAtMs: voice.peakAtMs,
    seed,
  });
}

function renderNavalVoice(
  voice: Extract<
    VoiceSpec,
    { readonly kind: 'cannon' | 'splash' | 'blast' | 'sink' | 'oceanMusic' }
  >,
  seed: number
): Samples {
  if (voice.kind === 'cannon') return cannon(seed);
  if (voice.kind === 'splash') return splash(seed);
  if (voice.kind === 'blast') return blast(seed);
  if (voice.kind === 'sink') return sink(seed);
  return oceanMusic(voice.durationMs, seed);
}

export function renderVoice(
  voice: VoiceSpec,
  seed: number,
  detuneCents: number
): Samples {
  const detune = 2 ** (detuneCents / 1200);
  if (
    voice.kind === 'bar' ||
    voice.kind === 'bell' ||
    voice.kind === 'soft' ||
    voice.kind === 'sonar'
  ) {
    return renderTonalVoice(voice, seed, detune);
  }
  if (
    voice.kind === 'thock' ||
    voice.kind === 'tick' ||
    voice.kind === 'felt' ||
    voice.kind === 'air'
  ) {
    return renderMechanicalVoice(voice, seed, detune);
  }
  return renderNavalVoice(voice, seed);
}

function seedFor(
  id: string,
  partIndex: number,
  variant: RecipeVariant
): number {
  let hash = 2166136261;
  for (const character of `${id}#${String(partIndex)}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  return (hash >>> 0) + variant.seedOffset;
}

export function renderRecipe(recipe: Recipe, variant: RecipeVariant): Samples {
  const layers = recipe.parts.map((part, index) => ({
    samples: renderVoice(
      part.voice,
      seedFor(recipe.id, index, variant),
      variant.detuneCents
    ),
    offsetMs: part.atMs,
    gain: part.gain,
  }));
  const spec = SONIC_LAYERS[recipe.layer];
  const mixed = mix(layers);
  if (recipe.layer === 'music') {
    const capped = capDuration(
      mixed,
      spec.maxDurationMs - SONIC_MASTER.encoderPaddingMs
    );
    return finishLoop(capped, {
      loudnessDecibels: spec.loudnessDecibels,
      ceilingDecibels: SONIC_MASTER.peakCeilingDecibels,
    });
  }
  const trimmed = capDuration(
    trimTail(mixed, SONIC_MASTER.tailFloorDecibels),
    spec.maxDurationMs - SONIC_MASTER.encoderPaddingMs
  );
  return finish(trimmed, {
    loudnessDecibels: spec.loudnessDecibels,
    ceilingDecibels: SONIC_MASTER.peakCeilingDecibels,
    fadeOutMs: SONIC_MASTER.fadeOutMs,
  });
}

export function bars(
  notes: readonly string[],
  stepMs: number,
  decayMs: number,
  options: {
    readonly startMs?: number;
    readonly gain?: number;
    readonly brightness?: number;
  } = {}
): readonly Part[] {
  return notes.map((note, index) => ({
    atMs: (options.startMs ?? 0) + index * stepMs,
    gain: options.gain ?? 1,
    voice: {
      kind: 'bar',
      note,
      decayMs,
      durationMs: Math.round(decayMs * 3.2),
      brightness: options.brightness ?? 0.8,
    },
  }));
}

export function bells(
  notes: readonly string[],
  stepMs: number,
  decayMs: number,
  options: { readonly startMs?: number; readonly gain?: number } = {}
): readonly Part[] {
  return notes.map((note, index) => ({
    atMs: (options.startMs ?? 0) + index * stepMs,
    gain: options.gain ?? 1,
    voice: {
      kind: 'bell',
      note,
      decayMs,
      durationMs: Math.round(decayMs * 3),
      brightness: 0.8,
    },
  }));
}

export function softs(
  notes: readonly string[],
  stepMs: number,
  decayMs: number,
  options: { readonly startMs?: number; readonly gain?: number } = {}
): readonly Part[] {
  return notes.map((note, index) => ({
    atMs: (options.startMs ?? 0) + index * stepMs,
    gain: options.gain ?? 1,
    voice: {
      kind: 'soft',
      note,
      decayMs,
      durationMs: Math.round(decayMs * 3),
      brightness: 0.7,
    },
  }));
}

export function key(
  bodyHz: number,
  durationMs: number,
  atMs = 0,
  gain = 1
): Part {
  return { atMs, gain, voice: { kind: 'thock', bodyHz, durationMs } };
}

export function click(brightnessHz: number, atMs = 0, gain = 1): Part {
  return { atMs, gain, voice: { kind: 'tick', brightnessHz } };
}

export type Placement = {
  readonly atMs?: number;
  readonly gain?: number;
};

export function cloth(
  thumpHz: number,
  durationMs: number,
  softness: number,
  placement: Placement = {}
): Part {
  return {
    atMs: placement.atMs ?? 0,
    gain: placement.gain ?? 1,
    voice: { kind: 'felt', thumpHz, durationMs, softness },
  };
}

export function swish(
  centerHz: number,
  durationMs: number,
  peakAtMs: number,
  placement: Placement = {}
): Part {
  return {
    atMs: placement.atMs ?? 0,
    gain: placement.gain ?? 1,
    voice: { kind: 'air', centerHz, durationMs, peakAtMs },
  };
}

export function recipe(
  id: string,
  layer: SonicLayer,
  usage: string,
  parts: readonly Part[]
): Recipe {
  const [category = '', name = ''] = id.split('.');
  return { id, layer, tags: [category, name], usage, parts };
}
