type BuiltIn = 'api-origin' | 'app-version' | 'app-store-id' | 'play-store-id' | 'push';

/** What `ci/build-app.sh` has written into `index.app.html`. */
export function builtIn(name: BuiltIn): string {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? '';
}
