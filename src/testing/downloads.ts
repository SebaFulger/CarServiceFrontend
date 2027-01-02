export interface SavedFile {
  readonly name: string;
  readonly file: Blob;
}

/** jsdom downloads nothing. This notes what the browser would have saved. */
export function watchDownloads(): readonly SavedFile[] {
  const saved: SavedFile[] = [];
  const files = new Map<string, Blob>();
  Object.assign(URL, {
    createObjectURL: (file: Blob) => {
      const url = `blob:test/${files.size}`;
      files.set(url, file);
      return url;
    },
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const file = files.get(this.href);
    if (file !== undefined) {
      saved.push({ name: this.download, file });
    }
  });
  return saved;
}

/** An error as it arrives where a file was asked for. */
export function errorFile(status: number, code: string): Blob {
  return new Blob(
    [JSON.stringify({ status, code, message: '', fieldErrors: [], requestId: 'r' })],
    {
      type: 'application/json',
    },
  );
}
