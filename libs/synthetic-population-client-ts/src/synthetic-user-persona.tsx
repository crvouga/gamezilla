import type {
  Persona,
  SkillLevel,
} from '@libs/synthetic-population-shared-ts/persona';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { useGameName } from './game-names';

export function useSkillLabel(): (level: SkillLevel) => string {
  const { t } = useLingui();
  const labels: Record<SkillLevel, () => string> = {
    beginner: () => t`Beginner`,
    casual: () => t`Casual`,
    intermediate: () => t`Intermediate`,
    strong: () => t`Strong`,
  };
  return (level) => labels[level]();
}

function useFavoriteGames(): (persona: Persona) => string {
  const gameName = useGameName();
  return (persona) => persona.favoriteGames.map(gameName).join(', ');
}

export function usePersonaCaption(): (persona: Persona) => string {
  const { t } = useLingui();
  const skill = useSkillLabel();
  const favoriteGames = useFavoriteGames();
  return (persona) => {
    const region = persona.homeRegion;
    const level = skill(persona.skillLevel);
    const games = favoriteGames(persona);
    return persona.favoriteGames.length === 0
      ? t`${region} · ${level}`
      : t`${region} · ${level} · Favorite games: ${games}`;
  };
}

function hour(value: number): string {
  return `${String(value).padStart(2, '0')}:00`;
}

/**
 * Who a Synthetic User is as a player: home region, skill level, favorite
 * games, daily schedule and thinking time. A user recorded before personas
 * says so instead.
 */
export function SyntheticUserPersona(props: {
  persona: Persona | null;
}): JSX.Element {
  const { t } = useLingui();
  const skill = useSkillLabel();
  const favoriteGames = useFavoriteGames();
  return (
    <MenuSection title={<Trans>Persona</Trans>}>
      <Show
        when={props.persona}
        fallback={
          <MenuRow
            title={<Trans>Persona</Trans>}
            value={t`Not recorded for this Synthetic User`}
            valueLines={2}
            dataSet={{ testid: 'synthetic-user-persona-missing' }}
          />
        }
      >
        {(persona) => (
          <>
            <MenuRow
              title={<Trans>Home region</Trans>}
              value={persona().homeRegion}
              dataSet={{ testid: 'synthetic-user-persona-region' }}
            />
            <MenuRow
              title={<Trans>Skill level</Trans>}
              value={skill(persona().skillLevel)}
              dataSet={{ testid: 'synthetic-user-persona-skill' }}
            />
            <MenuRow
              title={<Trans>Favorite games</Trans>}
              value={favoriteGames(persona())}
              valueLines={2}
            />
            <MenuRow
              title={<Trans>Daily schedule</Trans>}
              value={`${hour(persona().dailySchedule.startHour)}–${hour(persona().dailySchedule.endHour)} ${persona().dailySchedule.timeZone}`}
              valueLines={2}
            />
            <MenuRow
              title={<Trans>Thinking time</Trans>}
              value={t`${persona().thinkingTime.minMs / 1000}–${persona().thinkingTime.maxMs / 1000} seconds a move`}
              valueLines={2}
            />
          </>
        )}
      </Show>
    </MenuSection>
  );
}
