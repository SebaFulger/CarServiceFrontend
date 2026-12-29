/** Safari on a phone asks whether to download, and reads the file only after the answer. */
const KEPT_FOR_MS = 60_000;

/** Hands a file over to the browser, which saves it or asks what to do with it. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, KEPT_FOR_MS);
}
