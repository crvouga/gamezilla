import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import {
  StepTrack,
  type StepTrackStep,
} from '@pkgs/ui-root-client-ts/step-track';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, Show, untrack } from 'solid-js';
import { ContentStatusChip } from './content-chips';

export type PublicationStep = 'puzzles' | 'playtest' | 'validate' | 'publish';

export type PublicationActionPlace = 'lead' | 'done' | 'locked';

export type PublicationStepsProps = {
  readonly kind: ContentKind;
  readonly validation: 'unchecked' | 'valid' | 'invalid' | null;
  readonly proven: boolean;
  /** A pack's puzzles that are still drafts, by title. */
  readonly waitingOn: readonly string[];
  readonly next: PublicationStep;
  readonly progress:
    | {
        readonly label: string;
        readonly complete: boolean;
        readonly currentLabel: string;
        readonly statusInLead: boolean;
        readonly lead: JSX.Element;
        readonly action: JSX.Element;
      }
    | undefined;
  /** A puzzle's playtest, the first step's action; `true` as the lead. */
  readonly playtest: (lead: boolean) => JSX.Element;
  readonly validate: (place: PublicationActionPlace) => JSX.Element;
  readonly publish: (place: PublicationActionPlace) => JSX.Element;
  /** Opens a pack's first draft puzzle, to publish it there. */
  readonly onOpenWaiting?: (() => void) | undefined;
  /**
   * `false` while the game says the draft cannot be played (its authoring
   * `readable()`): the playtest waits on the editor's corrections.
   */
  readonly playable?: boolean | undefined;
  /**
   * Opens the place that corrects the draft: the board while the game
   * cannot play it, or where a failed check points (`fixTarget`).
   */
  readonly onFix?: ((where: 'details' | 'board') => void) | undefined;
  /** Where the failed check's finding is corrected, when it says. */
  readonly fixTarget?: 'details' | 'board' | undefined;
  /**
   * Why this person cannot publish, said under the Publish step in place
   * of its action (a compact permission denial).
   */
  readonly publishNote?: JSX.Element | undefined;
  /** The server refused the last publication: correcting it comes first. */
  readonly refused?: boolean | undefined;
};

function correctionFirst(props: PublicationStepsProps): boolean {
  return props.next === 'playtest' && props.playable === false;
}

export function publicationNextStep(args: {
  readonly validation: PublicationStepsProps['validation'];
  readonly needsProof?: boolean | undefined;
  readonly waiting?: boolean | undefined;
}): PublicationStep {
  if (args.waiting === true) return 'puzzles';
  if (args.needsProof === true) return 'playtest';
  return args.validation === 'valid' ? 'publish' : 'validate';
}

const ORDER: readonly PublicationStep[] = [
  'puzzles',
  'playtest',
  'validate',
  'publish',
];

function stateOf(
  step: PublicationStep,
  next: PublicationStep
): StepTrackStep['state'] {
  if (step === next) return 'current';
  return ORDER.indexOf(step) < ORDER.indexOf(next) ? 'done' : 'upcoming';
}

function NextLine(props: PublicationStepsProps): JSX.Element {
  const { t } = useLingui();
  const line = (): string => {
    const count = props.waitingOn.length;
    if (props.next === 'puzzles')
      return count === 1
        ? t`1 puzzle is still a draft. Publish it, then the pack.`
        : t`${count} puzzles are still drafts. Publish them, then the pack.`;
    if (correctionFirst(props))
      return t`Next: fix the draft as the editor says, then playtest.`;
    if (props.next === 'playtest')
      return t`Next: finish a playtest to show the puzzle can be solved.`;
    if (props.next === 'publish' && props.refused === true) return '';
    if (props.next === 'publish')
      return t`Ready: publish to share it with everyone who plays.`;
    return props.validation === 'invalid'
      ? t`Next: make the changes it needs, then validate again.`
      : t`Next: validate the draft, then publish it.`;
  };
  return (
    <Show when={line() !== ''}>
      <P
        variant="caption"
        tone="secondary"
        dataSet={{ testid: 'content-publication-status' }}
      >
        {line()}
      </P>
    </Show>
  );
}

function OpenWaiting(props: PublicationStepsProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Finish ${props.waitingOn[0] ?? ''}`}
      intent="primary"
      variant="solid"
      onClick={() => props.onOpenWaiting?.()}
      dataSet={{ testid: 'content-open-waiting' }}
    />
  );
}

function publishStepNote(
  props: PublicationStepsProps,
  next: PublicationStep
): JSX.Element {
  return next === 'publish' ? undefined : props.publishNote;
}

function publishState(
  props: PublicationStepsProps,
  next: PublicationStep
): StepTrackStep['state'] {
  if (props.progress?.complete) return 'done';
  if (next === 'publish' && props.refused === true && fixLead(props) !== null)
    return 'upcoming';
  return stateOf('publish', next);
}

function heldStateName(
  props: PublicationStepsProps,
  names: { fix: string; held: string; next: string }
): string {
  if (correctionFirst(props)) return names.fix;
  if (fixLead(props) === null) return names.next;
  return props.next === 'publish' ? names.held : names.fix;
}

function fixLead(props: PublicationStepsProps): 'details' | 'board' | null {
  if (props.onFix === undefined) return null;
  if (correctionFirst(props)) return 'board';
  if (props.next === 'validate' && props.validation === 'invalid')
    return props.fixTarget ?? null;
  if (props.next === 'publish' && props.refused === true)
    return props.fixTarget ?? null;
  return null;
}

function FixLead(props: {
  where: 'details' | 'board';
  kind: ContentKind;
  unplayable: boolean;
  onFix: (where: 'details' | 'board') => void;
}): JSX.Element {
  const { t } = useLingui();
  const title = () => {
    if (props.where === 'details') return t`Edit details`;
    if (props.kind === 'pack') return t`Edit puzzles`;
    return props.unplayable ? t`Fix the board` : t`Edit board`;
  };
  return (
    <Button
      title={title()}
      intent="primary"
      variant="solid"
      onClick={() => props.onFix(props.where)}
      dataSet={{ testid: `content-author-fix-${props.where}` }}
    />
  );
}

function useLead(
  props: PublicationStepsProps,
  next: () => PublicationStep
): () => JSX.Element {
  const lead = createMemo(() => `${next()}:${fixLead(props) ?? ''}`);
  return createMemo(() => {
    const [step, where] = lead().split(':');
    const fix = where === 'details' || where === 'board' ? where : null;
    return untrack((): JSX.Element => {
      if (step === 'puzzles') return <OpenWaiting {...props} />;
      const onFix = props.onFix;
      if (fix !== null && onFix !== undefined)
        return (
          <FixLead
            where={fix}
            kind={props.kind}
            unplayable={correctionFirst(props)}
            onFix={onFix}
          />
        );
      if (step === 'playtest') return props.playtest(true);
      return step === 'validate'
        ? props.validate('lead')
        : props.publish('lead');
    });
  });
}

function useTrackActions(
  props: PublicationStepsProps,
  next: () => PublicationStep
) {
  const place = (step: 'playtest' | 'validate' | 'publish') =>
    createMemo((): PublicationActionPlace => {
      if (
        step === 'validate' &&
        props.validation === 'valid' &&
        next() !== step
      )
        return 'done';
      const state = stateOf(step, next());
      if (state === 'current' && fixLead(props) !== null)
        return step === 'validate' ? 'done' : 'locked';
      if (state === 'current') return 'lead';
      return state === 'done' ? 'done' : 'locked';
    });
  const drawn = (
    at: () => PublicationActionPlace,
    draw: (where: PublicationActionPlace) => JSX.Element
  ) =>
    createMemo(() => {
      const where = at();
      return where === 'lead' ? undefined : untrack(() => draw(where));
    });
  return {
    playtest: drawn(place('playtest'), () => props.playtest(false)),
    validate: drawn(place('validate'), (where) => props.validate(where)),
    publish: drawn(place('publish'), (where) => props.publish(where)),
  };
}

function ProgressStatus(props: {
  progress: PublicationStepsProps['progress'];
}): JSX.Element {
  return (
    <Show when={!props.progress?.statusInLead}>
      <Show
        when={props.progress?.complete}
        fallback={
          <P
            variant="caption"
            tone="secondary"
            dataSet={{ testid: 'content-publication-status' }}
          >
            {props.progress?.label}
          </P>
        }
      >
        <StackHorizontal
          align="center"
          dataSet={{ testid: 'content-publication-status' }}
        >
          <ContentStatusChip status="published" />
        </StackHorizontal>
      </Show>
    </Show>
  );
}

/**
 * Where the draft stands on its way to publishing: the one next step's
 * action, filled, the one thing to press, with a line beside it saying
 * why (under it where the row is narrow); then every step in order as
 * status, each one short line: its number, its name and its state (done,
 * next or locked). A step behind the person keeps its action as an
 * outline; a step that waits keeps its action locked (muted, still
 * pressable, so it can say what is missing).
 */
type TrackActions = ReturnType<typeof useTrackActions>;
type StepLabels = {
  readonly puzzles: string;
  readonly playtest: string;
  readonly validate: string;
  readonly publish: string;
};

function puzzlesOrPlaytestStep(
  props: PublicationStepsProps,
  next: PublicationStep,
  actions: TrackActions,
  labels: StepLabels
): StepTrackStep {
  if (props.kind === 'pack')
    return {
      key: 'puzzles',
      label: labels.puzzles,
      state: stateOf('puzzles', next),
      dataSet: { testid: 'content-pack-puzzles-step' },
    };
  return {
    key: 'playtest',
    label: labels.playtest,
    state: stateOf('playtest', next),
    action: actions.playtest(),
    dataSet: {
      testid: 'content-proof',
      proven: String(props.proven),
    },
  };
}

function validateStep(
  props: PublicationStepsProps,
  next: PublicationStep,
  actions: TrackActions,
  labels: StepLabels
): StepTrackStep {
  const valid = props.validation === 'valid';
  return {
    key: 'validate',
    label: labels.validate,
    state: valid ? 'done' : stateOf('validate', next),
    action: actions.validate(),
    dataSet: valid
      ? { testid: 'content-validation-passed' }
      : { testid: 'content-validation-step' },
  };
}

function publishAction(
  props: PublicationStepsProps,
  actions: TrackActions
): JSX.Element {
  if (props.publishNote !== undefined) return undefined;
  if (props.progress === undefined) return actions.publish();
  return props.progress.action;
}

function publishStep(
  props: PublicationStepsProps,
  next: PublicationStep,
  actions: TrackActions,
  labels: StepLabels
): StepTrackStep {
  return {
    key: 'publish',
    label: labels.publish,
    state: publishState(props, next),
    action: publishAction(props, actions),
    note: publishStepNote(props, next),
  };
}

function trackSteps(
  props: PublicationStepsProps,
  next: PublicationStep,
  actions: TrackActions,
  labels: StepLabels
): StepTrackStep[] {
  return [
    puzzlesOrPlaytestStep(props, next, actions, labels),
    validateStep(props, next, actions, labels),
    publishStep(props, next, actions, labels),
  ];
}

export function PublicationSteps(props: PublicationStepsProps): JSX.Element {
  const { t } = useLingui();
  const next = createMemo(() => props.next);
  const usualLead = useLead(props, next);
  const lead = () =>
    props.progress === undefined ? usualLead() : props.progress.lead;
  const actions = useTrackActions(props, next);
  const labels: StepLabels = {
    get puzzles() {
      return t`Publish puzzles`;
    },
    get playtest() {
      return t`Playtest`;
    },
    get validate() {
      return t`Validate`;
    },
    get publish() {
      return t`Publish`;
    },
  };
  const steps = (): StepTrackStep[] =>
    trackSteps(props, next(), actions, labels);
  return (
    <StackVertical gap="md">
      <StackHorizontal gap="md" wrap align="center">
        {lead()}
        <Show
          when={props.progress === undefined}
          fallback={<ProgressStatus progress={props.progress} />}
        >
          <NextLine {...props} />
        </Show>
      </StackHorizontal>
      <StepTrack
        label={t`Steps to publish`}
        stateNames={{
          done: t`Done`,
          current:
            props.progress?.currentLabel ??
            heldStateName(props, {
              fix: t`Fix first`,
              held: t`Locked`,
              next: t`Next`,
            }),
          upcoming: t`Locked`,
        }}
        steps={steps()}
        dataSet={{ testid: 'content-publication-steps' }}
      />
    </StackVertical>
  );
}
