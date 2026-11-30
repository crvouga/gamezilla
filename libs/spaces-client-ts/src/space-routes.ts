import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import { releaseWebFocus } from '@pkgs/ui-root-shared-ts/release-web-focus';
import { type Accessor, createMemo } from 'solid-js';

export function spaceDetailHref(spaceId: string): string {
  return `/space/${spaceId}`;
}

export const SPACE_GAME_PARAM = 'game';

export function spaceGameHref(
  spaceId: string,
  game: string,
  extra: Readonly<Record<string, string>> = {}
): string {
  const query = new URLSearchParams({ [SPACE_GAME_PARAM]: game, ...extra });
  return `${spaceDetailHref(spaceId)}?${query.toString()}`;
}

export function normalizeSpaceRouteParam(
  id: string | string[] | undefined
): string {
  if (typeof id === 'string') return id;
  if (Array.isArray(id)) {
    for (const entry of id) {
      if (typeof entry === 'string' && entry.length > 0) return entry;
    }
  }
  return '';
}

export function useSpaceRouteId(): Accessor<string> {
  const params = useLocalSearchParams<{ id?: string | undefined }>();
  return createMemo<string>((last) => {
    const fromParams = normalizeSpaceRouteParam(params().id);
    return fromParams.length > 0 ? fromParams : (last ?? '');
  });
}

export function openSpaceDetail(router: AppRouter, spaceId: string): void {
  releaseWebFocus();
  router.push(spaceDetailHref(spaceId));
}

export function closeSpaceDetail(router: AppRouter): void {
  releaseWebFocus();
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace('/');
}
