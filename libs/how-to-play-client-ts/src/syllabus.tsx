import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { For } from 'solid-js';
import type { GameLesson } from './lesson';

export function Syllabus(props: {
  title: string;
  lesson: GameLesson;
  completed: number;
  isComplete: (index: number) => boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useLingui();
  return (
    <EmbeddedScreen
      screenId="game-how-to-play"
      title={<Trans>{props.title} classroom</Trans>}
      subtitle={
        <Trans>
          {props.completed} of {props.lesson.length} lessons complete
        </Trans>
      }
      dataSet={{ testid: 'game-how-to-play' }}
    >
      <ProgressBar
        accessibleLabel={t`Course progress`}
        progress={props.completed / props.lesson.length}
        tone={props.completed === props.lesson.length ? 'success' : 'tint'}
      />
      <MenuSection title={<Trans>Syllabus</Trans>}>
        <For each={props.lesson}>
          {(step, index) => (
            <MenuRow
              leading={<Badge intent="neutral" label={String(index() + 1)} />}
              title={step.title()}
              caption={step.objective()}
              value={props.isComplete(index()) ? t`Completed` : undefined}
              onClick={() => props.onOpen(step.id)}
              dataSet={{ testid: `practice-lesson-${index() + 1}` }}
            />
          )}
        </For>
      </MenuSection>
    </EmbeddedScreen>
  );
}
