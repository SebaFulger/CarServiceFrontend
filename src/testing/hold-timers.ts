/** Holds back what the app wants to do after so many milliseconds, until the test says that they have passed. */
export function holdTimers(milliseconds: number): { pass(): void } {
  const { setTimeout: start, clearTimeout: stop } = globalThis;
  const held = new Map<number, () => void>();
  let last = 0;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((work: () => void, delay?: number) => {
    if (delay !== milliseconds) {
      return start(work, delay);
    }
    // Below zero, where no timer of the browser is.
    held.set(--last, work);
    return last;
  }) as typeof setTimeout);
  vi.spyOn(globalThis, 'clearTimeout').mockImplementation((timer?: number) => {
    if (timer === undefined || !held.delete(timer)) {
      stop(timer);
    }
  });
  return {
    pass: () => {
      const due = [...held.values()];
      held.clear();
      due.forEach((work) => {
        work();
      });
    },
  };
}
