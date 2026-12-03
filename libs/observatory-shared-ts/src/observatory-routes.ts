export const ADMINISTRATION_PATH = '/admin';

export const PUZZLE_CATALOGUE_PATH = `${ADMINISTRATION_PATH}/puzzles`;

export const OBSERVATORY_PATH = `${ADMINISTRATION_PATH}/observatory`;

export const ONLINE_NOW_PATH = `${OBSERVATORY_PATH}/online`;

export function liveWatchPath(sessionId: string): string {
  return `${OBSERVATORY_PATH}/live/${sessionId}`;
}

export const SYNTHETIC_USERS_PATH = `${OBSERVATORY_PATH}/synthetic-users`;

export const SYNTHETIC_USER_DIRECTORY_PATH = `${SYNTHETIC_USERS_PATH}/directory`;

export const SYNTHETIC_POPULATION_WORKERS_PATH = `${SYNTHETIC_USERS_PATH}/workers`;

export const SYNTHETIC_POPULATION_EVENTS_PATH = `${SYNTHETIC_USERS_PATH}/events`;

export const SYNTHETIC_POPULATION_SETTINGS_PATH = `${SYNTHETIC_USERS_PATH}/settings`;

export function syntheticUserPath(id: string): string {
  return `${SYNTHETIC_USERS_PATH}/${id}`;
}

export function syntheticUserEventsPath(id: string): string {
  return `${syntheticUserPath(id)}/events`;
}

export function syntheticUserReplayPath(id: string): string {
  return `${syntheticUserPath(id)}/replay`;
}

export function syntheticUserInspectorPath(id: string): string {
  return `${syntheticUserPath(id)}/inspector`;
}
