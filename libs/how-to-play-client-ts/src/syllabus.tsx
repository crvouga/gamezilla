import { SpectatorIndicator } from '@pkgs/game-ui-client-ts/spectator-indicator';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { For, Show } from 'solid-js';
import type { Classroom } from './classroom';
import type { GameLesson } from './lesson';

export function Syllabus(props: {
  title: string;
  lesson: GameLesson;
  room: Classroom;
}) {
  const { t } = useLingui();
  const count = () =>
    props.lesson.filter((step) => props.room.completed(step.id)).length;
  const next = () =>
    props.lesson.find((step) => !props.room.completed(step.id));
  return (
    <EmbeddedScreen
      screenId="game-how-to-play"
      title={<Trans>{props.title} classroom</Trans>}
      subtitle={
        props.room.watching()
          ? t`Watching the host choose a lesson`
          : t`${count()} of ${props.lesson.length} lessons complete`
      }
      dataSet={{ testid: 'game-how-to-play' }}
    >
      <Show when={props.room.watching()}>
        <StackHorizontal align="center" gap="sm">
          <SpectatorIndicator />
          <P variant="caption">
            <Trans>The host leads the classroom for this space.</Trans>
          </P>
        </StackHorizontal>
      </Show>
      <Show when={!props.room.watching()}>
        <ProgressBar
          accessibleLabel={t`Course progress`}
          progress={count() / props.lesson.length}
          tone={count() === props.lesson.length ? 'success' : 'tint'}
        />
        <Show
          when={next()}
          fallback={
            <P
              variant="caption"
              dataSet={{ testid: 'practice-course-complete' }}
            >
              <Trans>
                Course complete. Choose any lesson below to practice again.
              </Trans>
            </P>
          }
        >
          {(step) => (
            <Button
              title={count() === 0 ? t`Start course` : t`Continue course`}
              onClick={() => props.room.choose(step().id)}
              dataSet={{ testid: 'practice-continue' }}
            />
          )}
        </Show>
      </Show>
      <For each={[false, true]}>
        {(challenge) => {
          const steps = () =>
            props.lesson.filter(
              (step) => Boolean(step.challenge) === challenge
            );
          return (
            <Show when={steps().length > 0}>
              <MenuSection
                title={challenge ? t`Skill checks` : t`Guided lessons`}
              >
                <For each={steps()}>
                  {(step) => {
                    const number = () => props.lesson.indexOf(step) + 1;
                    const done = () =>
                      !props.room.watching() && props.room.completed(step.id);
                    return (
                      <MenuRow
                        leading={
                          <Badge
                            intent={done() ? 'success' : 'neutral'}
                            label={String(number())}
                          />
                        }
                        title={step.title()}
                        caption={step.objective()}
                        value={done() ? t`Completed` : undefined}
                        onClick={
                          props.room.watching()
                            ? undefined
                            : () => props.room.choose(step.id)
                        }
                        hideChevron={props.room.watching()}
                        dataSet={{ testid: `practice-lesson-${number()}` }}
                      />
                    );
                  }}
                </For>
              </MenuSection>
            </Show>
          );
        }}
      </For>
    </EmbeddedScreen>
  );
}
