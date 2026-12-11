import { contentBuilderStanding } from '@libs/puzzle-publication-client-ts/content-builder-standing';
import {
  ContentPublicationControlsView,
  type ContentPublicationControlsViewProps,
} from '@libs/puzzle-publication-client-ts/content-publication-controls-view';
import { ContentRefusalNotice } from '@libs/puzzle-publication-client-ts/content-publication-refusal';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';
import { createSignal } from 'solid-js';
import { fn } from 'storybook/test';
import {
  ContentAuthorCopiesListView,
  type ContentAuthorCopy,
  ContentCopyConfirm,
} from './content-author-copies-list';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
} from './content-author-screen-view';
import {
  COUNTING_BODY,
  StoryCountingEditor,
  StoryCountingPlayer,
  StoryDraftHistory,
  StoryPlaytest,
} from './content-story.example';
import { ContentWithdrawConfirm } from './content-withdraw';

type Publication = Partial<ContentPublicationControlsViewProps>;

type Slots = Pick<
  ContentAuthorScreenViewProps,
  'history' | 'stage' | 'preview' | 'keptCopies'
>;

export const STORY_COPIES: readonly ContentAuthorCopy[] = [
  {
    id: 'copy-current',
    title: 'Count to seven',
    difficulty: 'Easy',
    description: 'Reach seven exactly, one or two steps at a time.',
    conflicted: false,
    validation: 'unchecked',
  },
  {
    id: 'copy-earlier',
    title: 'Count to five',
    difficulty: 'Easy',
    description: 'Reach five exactly.',
    conflicted: true,
    validation: 'valid',
  },
];

export function StoryCopies(props: {
  copies?: readonly ContentAuthorCopy[];
  onSelect?: (draftId: string) => void;
}): JSX.Element {
  const copies = () => props.copies ?? STORY_COPIES;
  return (
    <ContentAuthorCopiesListView
      copies={copies()}
      currentId={copies()[0]?.id ?? ''}
      disabled={false}
      onSelect={(id) => props.onSelect?.(id)}
    />
  );
}
export type AuthorStoryOptions = {
  readonly publication?: Publication | undefined;
  readonly slots?: (() => Partial<Slots>) | undefined;
  readonly refused?: boolean | undefined;
  readonly playtestStarted?: boolean | undefined;
  readonly confirms?: (() => JSX.Element) | undefined;
};

function StoryRefusal(): JSX.Element {
  return (
    <ContentRefusalNotice
      refusal={{
        mutationId: 'f00d0000-0000-4000-8000-000000000001',
        mutationName: 'publishPuzzleContent',
        code: 'PUZZLE_PUBLICATION_INVALID',
        message: 'The puzzle cannot be finished from its start.',
        meta: JSON.stringify({
          issues: [
            {
              code: 'UNSOLVABLE',
              message: 'The puzzle cannot be finished from its start.',
            },
          ],
        }),
      }}
      issue="UNSOLVABLE"
      onDismiss={fn()}
    />
  );
}

function publicationProps(
  kind: ContentAuthorScreenViewProps['kind'],
  overrides: Publication
) {
  return {
    copyState: { kind: 'draft' },
    kind,
    validation: 'unchecked',
    validationMessage: '',
    proven: false,
    pending: null,
    published: false,
    disabled: false,
    onValidate: fn(async () => undefined),
    onPublish: fn(async () => undefined),
    onViewPublication: fn(),
    onWithdraw: fn(),
    ...overrides,
  } satisfies ContentPublicationControlsViewProps;
}

function StoryConfirms(props: {
  title: string;
  withdrawing: Accessor<boolean>;
  copying: Accessor<boolean>;
  setWithdrawing: (value: boolean) => void;
  setCopying: (value: boolean) => void;
}): JSX.Element {
  return (
    <>
      <ContentWithdrawConfirm
        visible={props.withdrawing()}
        title={props.title}
        onClose={() => props.setWithdrawing(false)}
        onWithdraw={fn(async () => undefined)}
      />
      <ContentCopyConfirm
        visible={props.copying()}
        title="Count to five"
        disabled={false}
        onClose={() => props.setCopying(false)}
        onChoose={fn(async () => undefined)}
      />
    </>
  );
}

function storyPublication(
  args: ContentAuthorScreenViewProps,
  options: AuthorStoryOptions,
  publication: ReturnType<typeof publicationProps>,
  onWithdraw: () => void
): JSX.Element {
  return (
    <ContentPublicationControlsView
      {...publication}
      before={
        args.kind === 'pack'
          ? undefined
          : (next) => (
              <StoryPlaytest
                disabled={args.disabled}
                next={next()}
                again={publication.proven}
                started={options.playtestStarted === true}
              />
            )
      }
      onWithdraw={onWithdraw}
      onFix={fn()}
      refused={options.refused === true}
      refusalIssue={options.refused === true ? 'UNSOLVABLE' : null}
      fixTarget={options.refused === true ? 'board' : publication.fixTarget}
    />
  );
}

export function renderAuthorStory(
  args: ContentAuthorScreenViewProps,
  options: AuthorStoryOptions = {}
): JSX.Element {
  const [withdrawing, setWithdrawing] = createSignal(false);
  const [copying, setCopying] = createSignal(false);
  const publication = publicationProps(args.kind, {
    disabled: args.disabled,
    ...options.publication,
  });
  let chosen: Partial<Slots> | undefined;
  const slot = <K extends keyof Slots>(key: K): Partial<Slots>[K] => {
    chosen ??= options.slots?.() ?? {};
    return chosen[key];
  };
  return (
    <ContentAuthorScreenView
      {...args}
      standing={contentBuilderStanding({
        ...publication,
        waitingOn: publication.waitingOn ?? [],
        playable: args.playable,
      })}
      history={slot('history') ?? <StoryDraftHistory />}
      stage={slot('stage') ?? <StoryCountingEditor target="7" />}
      preview={
        slot('preview') ?? <StoryCountingPlayer state="count:0" disabled />
      }
      keptCopies={
        slot('keptCopies') ?? <StoryCopies onSelect={() => setCopying(true)} />
      }
      refusal={options.refused === true ? <StoryRefusal /> : undefined}
      refused={options.refused === true}
      publication={storyPublication(args, options, publication, () =>
        setWithdrawing(true)
      )}
      confirms={
        <>
          <StoryConfirms
            title={args.body.title}
            withdrawing={withdrawing}
            copying={copying}
            setWithdrawing={setWithdrawing}
            setCopying={setCopying}
          />
          {options.confirms?.()}
        </>
      }
    />
  );
}

export const AUTHOR_STORY_ARGS = {
  status: 'ready',
  documentId: '5d0c1a00-0000-4000-8000-0000000000a1',
  draftId: '5d0c1a00-0000-4000-8000-0000000000a2',
  kind: 'puzzle',
  body: COUNTING_BODY,
  save: { saving: false, dirty: false, error: null },
  conflicted: false,
  metadataDisabled: false,
  disabled: false,
  place: { screen: 'board' },
  onOpen: fn(),
  standing: { kind: 'playtest' },
  playable: true,
  previewable: true,
  copies: 2,
  onChangeBody: fn(),
  onSaveAgain: fn(),
  onOpenWaiting: fn(),
  onViewPublication: fn(),
  onReturnToLibrary: fn(),
  onLeave: fn(),
} satisfies ContentAuthorScreenViewProps;

export const AUTHOR_STORY_PACK = {
  kind: 'pack',
  body: {
    ...COUNTING_BODY,
    title: 'Weekend counts',
    description: 'Three puzzles that get harder.',
    difficulty: '',
    definition: '{"items":[]}',
  },
} satisfies Partial<ContentAuthorScreenViewProps>;

export const AUTHOR_STORY_PARAMETERS = {
  appRouter: true,
  controls: {
    exclude: [
      'denial',
      'body',
      'save',
      'place',
      'standing',
      'history',
      'publication',
      'stage',
      'preview',
      'keptCopies',
      'refusal',
      'confirms',
    ],
  },
} as const;

export const PUBLICATION_READY = {
  validation: 'valid',
  proven: true,
} satisfies Publication;

export const PUBLICATION_PUBLISHED = {
  ...PUBLICATION_READY,
  published: true,
  copyState: { kind: 'edition', current: true },
} satisfies Publication;
