export class RoomStorageArchive {
  fetch(): Response {
    return new Response('Retained room storage is read-only', { status: 410 });
  }

  alarm(): void {}
}
