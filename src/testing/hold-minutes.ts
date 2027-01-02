const MINUTE_MS = 60_000;

/** Holds back what the app does every minute, until the test says that one has passed. Call it before the app starts. */
export function holdMinutes(): { pass(): void } {
  const held: (() => void)[] = [];
  const { setInterval: start } = globalThis;
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((work: () => void, delay?: number) =>
    delay === MINUTE_MS ? held.push(work) : start(work, delay)) as typeof setInterval);
  return {
    pass: () => {
      held.forEach((work) => {
        work();
      });
    },
  };
}
