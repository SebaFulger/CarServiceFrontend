/**
 * Inside an app the page comes from the phone, so the API is at another origin. `ci/build-app.sh` writes it into the
 * page, and all environments share the same scripts.
 */
const origin = document.querySelector<HTMLMetaElement>('meta[name="api-origin"]')?.content;
if (!origin?.startsWith('http')) {
  throw new Error('The page does not say where the API is');
}

export const environment = {
  apiBaseUrl: `${origin}/api/v1`,
};
