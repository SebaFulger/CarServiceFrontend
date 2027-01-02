/** The real one, also while a test holds the time. */
const nextTurn = globalThis.setTimeout.bind(globalThis);

/** How many files are being read, sealed or opened at the moment. */
let running = 0;

function during<Result>(work: Promise<Result>): Promise<Result> {
  running++;
  const isOver = () => {
    running--;
  };
  work.then(isOver, isOver);
  return work;
}

/** Counts from now on. Once for each file of tests. */
export function watchFileWork(): void {
  const { subtle } = crypto;
  for (const method of ['importKey', 'encrypt', 'decrypt'] as const) {
    const real = subtle[method].bind(subtle) as (...all: unknown[]) => Promise<unknown>;
    Object.assign(subtle, { [method]: (...all: unknown[]) => during(real(...all)) });
  }
  // eslint-disable-next-line @typescript-eslint/unbound-method -- It gets its reader below.
  const read = FileReader.prototype.readAsDataURL;
  FileReader.prototype.readAsDataURL = function (file) {
    void during(
      new Promise((done) => {
        this.addEventListener('loadend', done);
      }),
    );
    read.call(this, file);
  };
}

/**
 * Waits until nothing works on files any more. An app that a test has stopped still ends the step that it was at, such as
 * a file that it seals. After the last test the environment goes, and a reader that is not done by then finds another
 * `Uint8Array` than the one it began with: the run fails, although every test has passed.
 */
export async function fileWorkIsDone(): Promise<void> {
  // One step begins the next without a pause, so a turn of the event loop without any is the end.
  do {
    await new Promise((turn) => {
      nextTurn(turn);
    });
  } while (running > 0);
}
