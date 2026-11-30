export type ClipboardPort = {
  readonly writeText: (text: string) => Promise<void>;
};

export type RecordingClipboard = ClipboardPort & {
  readonly writes: readonly string[];
  readonly last: () => string | null;
};

export function createRecordingClipboard(): RecordingClipboard {
  const writes: string[] = [];
  return {
    writes,
    last: () => writes.at(-1) ?? null,
    writeText: (text) => {
      writes.push(text);
      return Promise.resolve();
    },
  };
}

export function recordClipboard(base: ClipboardPort): RecordingClipboard {
  const recording = createRecordingClipboard();
  return {
    ...recording,
    writeText: async (text) => {
      await base.writeText(text);
      await recording.writeText(text);
    },
  };
}
