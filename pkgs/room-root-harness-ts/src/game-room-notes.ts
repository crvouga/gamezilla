import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';

type Note = { readonly to: string; readonly text: string };

function isNote(p: unknown): p is Note {
  return (
    isPlainRecord(p) &&
    typeof p['to'] === 'string' &&
    p['to'].length > 0 &&
    typeof p['text'] === 'string' &&
    p['text'].length > 0
  );
}

type NotesByPerson = Readonly<Record<string, readonly string[]>>;

function isNotesByPerson(v: unknown): v is NotesByPerson {
  return (
    isPlainRecord(v) &&
    Object.values(v).every(
      (list) =>
        Array.isArray(list) && list.every((text) => typeof text === 'string')
    )
  );
}

const notesAttr = createAttrNamespace('game-room').json(
  'sealed-notes',
  (v): NotesByPerson => (isNotesByPerson(v) ? v : {})
);

export const SealNote = createMessageNamespace('game-room-cmd')(
  'seal-note',
  isNote
);

export const NoteSealed = createMessageNamespace('game-room-evt')(
  'note-sealed',
  isNote
);

export function initialNotes(): RoomState {
  return notesAttr({});
}

export function handleNote(msg: Message): HandleResult | null {
  if (!SealNote.is(msg)) return null;
  return { ok: true, events: [NoteSealed(msg.payload)] };
}

export function reduceNote(state: RoomState, event: Message): RoomState | null {
  if (!NoteSealed.is(event)) return null;
  const notes = notesAttr.from(state);
  const { to, text } = event.payload;
  return {
    ...state,
    ...notesAttr({ ...notes, [to]: [...(notes[to] ?? []), text] }),
  };
}

export function noteAudience(event: Message): readonly string[] | null {
  return NoteSealed.is(event) ? [event.payload.to] : null;
}

export function readNotes(state: RoomState, person: string): readonly string[] {
  return notesAttr.from(state)[person] ?? [];
}
