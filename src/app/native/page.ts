/** What `ci/build-app.sh` has written into `index.app.html`. */
export function builtIn(name: 'api-origin' | 'app-version' | 'app-store-id' | 'push'): string {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? '';
}
