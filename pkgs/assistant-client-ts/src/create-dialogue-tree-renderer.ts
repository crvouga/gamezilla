import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  AssistantAction,
  AssistantSpeakAction,
} from '@pkgs/assistant-shared-ts/action';
import type {
  AssistantClock,
  AssistantClockHandle,
} from '@pkgs/assistant-shared-ts/clock';
import type { Assistant } from '@pkgs/assistant-shared-ts/engine';
import type { DialogueRng } from '@pkgs/assistant-shared-ts/pick-variant';
import {
  pickDialogueVariant,
  substituteDialogueText,
} from '@pkgs/assistant-shared-ts/pick-variant';
import type { AssistantRenderer } from '@pkgs/assistant-shared-ts/renderer';
import {
  createSplitMix32,
  hashSeedString,
} from '@pkgs/assistant-shared-ts/rng';
import type {
  DialogueContext,
  DialogueLookupKey,
  DialogueTree,
} from '@pkgs/assistant-shared-ts/types';
import { emitAssistantSpeakingMessage } from './assistant-speaking-bridge';

export type CreateAssistantDialogueTreeRendererDeps<TPayload> = {
  readonly getAssistant: () => Assistant<TPayload> | null;
  readonly tree: DialogueTree;
  readonly clock: AssistantClock;
  readonly contextFromAction: (action: AssistantSpeakAction) => DialogueContext;
  readonly rng?: DialogueRng;
  readonly rngSeed?: string;
};

type SequenceStep = { readonly text: string; readonly holdMs: number };

type SequencePlayer = {
  cancel(): void;
  play(
    steps: readonly SequenceStep[],
    ctx: DialogueContext,
    emitLine: (text: string | null) => void
  ): void;
};

function lineTextFor(step: SequenceStep, ctx: DialogueContext): string | null {
  const text = substituteDialogueText(step.text, ctx);
  return text.length > 0 ? text : null;
}

function createSequencePlayer(clock: AssistantClock): SequencePlayer {
  let scheduled: AssistantClockHandle[] = [];
  let generation = 0;

  function cancel(): void {
    generation += 1;
    for (const handle of scheduled) handle.cancel();
    scheduled = [];
  }

  return {
    cancel,
    play(steps, ctx, emitLine) {
      cancel();
      const playGeneration = generation;
      const first = present(steps[0], 'first dialogue sequence step');
      const later = steps.slice(1);
      emitLine(lineTextFor(first, ctx));
      let delayMs = first.holdMs;
      for (const step of later) {
        if (generation !== playGeneration) return;
        const stepDelayMs = delayMs;
        scheduled.push(
          clock.setTimeout(() => emitLine(lineTextFor(step, ctx)), stepDelayMs)
        );
        delayMs += step.holdMs;
      }
    },
  };
}

function emitLineForAssistant<TPayload>(
  getAssistant: () => Assistant<TPayload> | null,
  text: string | null
): void {
  const inst = getAssistant();
  if (inst === null) return;
  emitAssistantSpeakingMessage(inst, text, { bubbleResolving: false });
}

function resolveSingleLine(args: {
  readonly node: { readonly variants: readonly string[] };
  readonly lookupKey: DialogueLookupKey;
  readonly ctx: DialogueContext;
  readonly rng: DialogueRng;
  readonly lastIndexByKey: Map<string, number>;
}): string | null {
  return pickDialogueVariant({
    variants: args.node.variants,
    lookupKey: args.lookupKey,
    ctx: args.ctx,
    rng: args.rng,
    lastIndexByKey: args.lastIndexByKey,
  });
}

export function createAssistantDialogueTreeRenderer<TPayload>(
  deps: CreateAssistantDialogueTreeRendererDeps<TPayload>
): AssistantRenderer {
  const rng =
    deps.rng ??
    createSplitMix32(hashSeedString(deps.rngSeed ?? 'dialogue-tree'));
  const lastIndexByKey = new Map<string, number>();
  const sequence = createSequencePlayer(deps.clock);
  const emit = (text: string | null) =>
    emitLineForAssistant(deps.getAssistant, text);

  function renderSpeak(action: AssistantSpeakAction): void {
    const lookupKey = action.dialogueKey;
    if (lookupKey === undefined) return;
    const ctx = deps.contextFromAction(action);
    const node = deps.tree.lookup(lookupKey, ctx);
    if (node === null) return;

    sequence.cancel();
    if (node.kind === 'sequence') {
      if (node.steps.length === 0) return;
      sequence.play(node.steps, ctx, emit);
      return;
    }

    const text = resolveSingleLine({
      node,
      lookupKey,
      ctx,
      rng,
      lastIndexByKey,
    });
    if (text === null || text.length === 0) return;
    emit(text);
  }

  return {
    render(action: AssistantAction): void {
      if (action.kind === 'silence') {
        sequence.cancel();
        emit(null);
        return;
      }
      if (action.kind !== 'speak') return;
      renderSpeak(action);
    },
  };
}
