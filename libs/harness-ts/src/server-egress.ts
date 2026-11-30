export type HarnessServerEgress = {
  readonly unanswered: () => readonly string[];
  readonly record: (href: string) => void;
};

export function createHarnessServerEgress(): HarnessServerEgress {
  const hrefs: string[] = [];
  return {
    unanswered: () => [...hrefs],
    record: (href) => {
      hrefs.push(href);
    },
  };
}
