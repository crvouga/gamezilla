import type { Intent } from './intents';
import type { DialogueLookupKey } from './types';

const CANDIDATE_DATA: unique symbol = Symbol('assistantCandidate');

export type AssistantCandidate = {
  readonly __brand: 'AssistantCandidate';
  readonly [CANDIDATE_DATA]: CandidateCore;
};

export type CandidateCore = {
  readonly intent: Intent;
  readonly weight: number;
  readonly cost: number;
  readonly cooldownMs: number;
  readonly payloadRef: string;
  readonly dialogueKey?: DialogueLookupKey | undefined;
  readonly tags: readonly string[];
  readonly minSkill?: number | undefined;
  readonly minFrustration?: number | undefined;
};

export function defineCandidate(args: {
  readonly intent: Intent;
  readonly weight: number;
  readonly cost: number;
  readonly cooldownMs: number;
  readonly payloadRef: string;
  readonly dialogueKey?: DialogueLookupKey | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly minSkill?: number | undefined;
  readonly minFrustration?: number | undefined;
}): AssistantCandidate {
  const core: CandidateCore = {
    intent: args.intent,
    weight: args.weight,
    cost: args.cost,
    cooldownMs: args.cooldownMs,
    payloadRef: args.payloadRef,
    tags: args.tags ?? [],
    ...(args.dialogueKey !== undefined
      ? { dialogueKey: args.dialogueKey }
      : {}),
    ...(args.minSkill !== undefined ? { minSkill: args.minSkill } : {}),
    ...(args.minFrustration !== undefined
      ? { minFrustration: args.minFrustration }
      : {}),
  };
  const candidate: AssistantCandidate = {
    __brand: 'AssistantCandidate',
    [CANDIDATE_DATA]: core,
  };
  return candidate;
}

export function readCandidate(candidate: AssistantCandidate): CandidateCore {
  return candidate[CANDIDATE_DATA];
}
